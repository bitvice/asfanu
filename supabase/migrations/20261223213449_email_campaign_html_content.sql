ALTER TABLE public.email_campaigns
    ADD COLUMN body_format TEXT NOT NULL DEFAULT 'text'
        CHECK (body_format IN ('text', 'html'));

DROP FUNCTION public.create_email_campaign_with_recipients(TEXT, TEXT, TEXT, JSONB);
CREATE FUNCTION public.create_email_campaign_with_recipients(
    p_name TEXT,
    p_subject TEXT,
    p_body TEXT,
    p_recipients JSONB,
    p_body_format TEXT DEFAULT 'text'
) RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_campaign_id UUID;
BEGIN
    IF public.get_current_user_role() IS NULL
        OR public.get_current_user_role() NOT IN ('admin', 'operator') THEN
        RAISE EXCEPTION 'Nu aveți permisiunea de a crea campanii de email.';
    END IF;
    IF jsonb_typeof(p_recipients) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Lista destinatarilor trebuie să fie un array JSON.';
    END IF;

    INSERT INTO public.email_campaigns (
        name, subject, body, body_format, consent_confirmed_at, created_by
    ) VALUES (
        p_name, p_subject, p_body, p_body_format, NOW(), auth.uid()
    )
    RETURNING id INTO v_campaign_id;

    INSERT INTO public.email_campaign_recipients (campaign_id, email, name)
    SELECT v_campaign_id, recipient.email, recipient.name
    FROM jsonb_to_recordset(p_recipients) AS recipient(email TEXT, name TEXT);
    RETURN v_campaign_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_email_campaign_with_recipients(TEXT, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_email_campaign_with_recipients(TEXT, TEXT, TEXT, JSONB, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_email_campaign_delivery()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_state public.email_campaign_dispatch_state%ROWTYPE;
    v_campaign public.email_campaigns%ROWTYPE;
    v_recipient public.email_campaign_recipients%ROWTYPE;
    v_token UUID;
BEGIN
    SELECT * INTO STRICT v_state FROM public.email_campaign_dispatch_state
    WHERE id = TRUE FOR UPDATE;

    IF v_state.recipient_id IS NOT NULL THEN
        IF v_state.lease_until > clock_timestamp() THEN RETURN NULL; END IF;

        -- SMTP cannot provide exactly-once delivery after a process interruption.
        PERFORM 1 FROM public.email_campaigns
        WHERE id = (
            SELECT campaign_id FROM public.email_campaign_recipients
            WHERE id = v_state.recipient_id
        ) FOR UPDATE;
        UPDATE public.email_campaign_recipients
        SET status = 'failed',
            error = 'Trimitere întreruptă cu rezultat incert. Verificați în SMTP înainte de reîncercare pentru a evita duplicatele.',
            updated_at = clock_timestamp()
        WHERE id = v_state.recipient_id AND status = 'sending';
        UPDATE public.email_campaign_dispatch_state
        SET recipient_id = NULL, claim_token = NULL, lease_until = NULL,
            next_send_at = clock_timestamp() + INTERVAL '60 seconds'
        WHERE id = TRUE;
    END IF;

    UPDATE public.email_campaigns AS campaign
    SET status = CASE WHEN EXISTS (
            SELECT 1 FROM public.email_campaign_recipients
            WHERE campaign_id = campaign.id AND status = 'failed'
        ) THEN 'failed' ELSE 'sent' END,
        sent_at = CASE WHEN EXISTS (
            SELECT 1 FROM public.email_campaign_recipients
            WHERE campaign_id = campaign.id AND status = 'failed'
        ) THEN NULL ELSE clock_timestamp() END,
        updated_at = clock_timestamp()
    WHERE campaign.status IN ('sending', 'paused')
        AND NOT EXISTS (
            SELECT 1 FROM public.email_campaign_recipients
            WHERE campaign_id = campaign.id AND status IN ('pending', 'sending')
        );

    IF (SELECT next_send_at FROM public.email_campaign_dispatch_state WHERE id = TRUE)
        > clock_timestamp() THEN RETURN NULL; END IF;

    SELECT * INTO v_campaign FROM public.email_campaigns AS campaign
    WHERE campaign.status = 'sending'
        AND EXISTS (
            SELECT 1 FROM public.email_campaign_recipients
            WHERE campaign_id = campaign.id AND status = 'pending'
        )
    ORDER BY campaign.last_dispatched_at NULLS FIRST, campaign.created_at, campaign.id
    LIMIT 1 FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN NULL; END IF;

    SELECT * INTO v_recipient FROM public.email_campaign_recipients
    WHERE campaign_id = v_campaign.id AND status = 'pending'
    ORDER BY email, id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;

    v_token := gen_random_uuid();
    UPDATE public.email_campaign_recipients
    SET status = 'sending', error = NULL, updated_at = clock_timestamp()
    WHERE id = v_recipient.id;
    UPDATE public.email_campaign_dispatch_state
    SET recipient_id = v_recipient.id, claim_token = v_token,
        lease_until = clock_timestamp() + INTERVAL '5 minutes',
        next_send_at = clock_timestamp() + INTERVAL '60 seconds'
    WHERE id = TRUE;
    UPDATE public.email_campaigns
    SET last_dispatched_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE id = v_campaign.id;

    RETURN jsonb_build_object(
        'recipientId', v_recipient.id,
        'campaignId', v_campaign.id,
        'email', v_recipient.email,
        'subject', v_campaign.subject,
        'body', v_campaign.body,
        'bodyFormat', v_campaign.body_format,
        'claimToken', v_token
    );
END;
$$;

NOTIFY pgrst, 'reload schema';