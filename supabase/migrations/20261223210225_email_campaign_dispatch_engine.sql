ALTER TABLE public.email_campaigns
    DROP CONSTRAINT IF EXISTS email_campaigns_status_check;
ALTER TABLE public.email_campaigns
    ADD CONSTRAINT email_campaigns_status_check
        CHECK (status IN ('draft', 'sending', 'paused', 'sent', 'failed')),
    ADD COLUMN last_dispatched_at TIMESTAMPTZ;

ALTER TABLE public.email_campaign_recipients ADD COLUMN smtp_message_id TEXT;

CREATE TABLE public.email_campaign_dispatch_state (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    next_send_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    recipient_id UUID REFERENCES public.email_campaign_recipients(id),
    claim_token UUID,
    lease_until TIMESTAMPTZ,
    CHECK (
        (recipient_id IS NULL AND claim_token IS NULL AND lease_until IS NULL)
        OR (recipient_id IS NOT NULL AND claim_token IS NOT NULL AND lease_until IS NOT NULL)
    )
);
INSERT INTO public.email_campaign_dispatch_state (id) VALUES (TRUE);
ALTER TABLE public.email_campaign_dispatch_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_campaign_dispatch_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.email_campaign_dispatch_state TO service_role;

CREATE INDEX idx_email_campaigns_dispatch
    ON public.email_campaigns (last_dispatched_at NULLS FIRST, created_at)
    WHERE status = 'sending';

CREATE FUNCTION public.start_email_campaign(p_campaign_id UUID, p_retry_failed BOOLEAN DEFAULT FALSE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_status TEXT;
BEGIN
    IF public.get_current_user_role() IS NULL
        OR public.get_current_user_role() NOT IN ('admin', 'operator') THEN
        RAISE EXCEPTION 'Nu aveți permisiunea de a porni campanii de email.';
    END IF;

    SELECT status INTO v_status FROM public.email_campaigns
    WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campania de email nu a fost găsită.';
    END IF;
    IF v_status = 'sending' THEN RETURN; END IF;
    IF v_status = 'sent' THEN
        RAISE EXCEPTION 'Această campanie a fost deja trimisă.';
    END IF;
    IF v_status = 'failed' AND NOT p_retry_failed THEN
        RAISE EXCEPTION 'Folosiți opțiunea de reîncercare pentru emailurile eșuate.';
    END IF;
    IF p_retry_failed AND v_status <> 'failed' THEN
        RAISE EXCEPTION 'Reîncercarea este permisă doar pentru campanii cu erori.';
    END IF;

    IF p_retry_failed THEN
        UPDATE public.email_campaign_recipients
        SET status = 'pending', error = NULL, updated_at = clock_timestamp()
        WHERE campaign_id = p_campaign_id AND status = 'failed';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.email_campaign_recipients
        WHERE campaign_id = p_campaign_id AND status IN ('pending', 'sending')
    ) THEN
        RAISE EXCEPTION 'Campania nu are destinatari în așteptare.';
    END IF;

    UPDATE public.email_campaigns
    SET status = 'sending', sent_at = NULL, updated_at = clock_timestamp()
    WHERE id = p_campaign_id;
END;
$$;

CREATE FUNCTION public.pause_email_campaign(p_campaign_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_status TEXT;
BEGIN
    IF public.get_current_user_role() IS NULL
        OR public.get_current_user_role() NOT IN ('admin', 'operator') THEN
        RAISE EXCEPTION 'Nu aveți permisiunea de a opri campanii de email.';
    END IF;
    SELECT status INTO v_status FROM public.email_campaigns
    WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campania de email nu a fost găsită.';
    END IF;
    IF v_status = 'paused' THEN RETURN; END IF;
    IF v_status <> 'sending' THEN
        RAISE EXCEPTION 'Doar o campanie în curs poate fi pusă pe pauză.';
    END IF;
    UPDATE public.email_campaigns
    SET status = 'paused', updated_at = clock_timestamp()
    WHERE id = p_campaign_id;
END;
$$;

CREATE FUNCTION public.claim_email_campaign_delivery()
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
        'claimToken', v_token
    );
END;
$$;

CREATE FUNCTION public.finish_email_campaign_delivery(
    p_claim_token UUID, p_error TEXT DEFAULT NULL, p_message_id TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_state public.email_campaign_dispatch_state%ROWTYPE;
    v_campaign_id UUID;
BEGIN
    SELECT * INTO STRICT v_state FROM public.email_campaign_dispatch_state
    WHERE id = TRUE FOR UPDATE;
    IF v_state.claim_token IS DISTINCT FROM p_claim_token OR p_claim_token IS NULL THEN
        RAISE EXCEPTION 'Rezervarea trimiterii nu mai este validă.';
    END IF;

    SELECT campaign_id INTO STRICT v_campaign_id
    FROM public.email_campaign_recipients WHERE id = v_state.recipient_id;
    PERFORM 1 FROM public.email_campaigns WHERE id = v_campaign_id FOR UPDATE;

    UPDATE public.email_campaign_recipients
    SET status = CASE WHEN p_error IS NULL THEN 'sent' ELSE 'failed' END,
        sent_at = CASE WHEN p_error IS NULL THEN clock_timestamp() ELSE NULL END,
        error = LEFT(p_error, 500), smtp_message_id = p_message_id,
        updated_at = clock_timestamp()
    WHERE id = v_state.recipient_id AND status = 'sending';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Destinatarul rezervat nu mai este în curs de trimitere.';
    END IF;

    UPDATE public.email_campaign_dispatch_state
    SET recipient_id = NULL, claim_token = NULL, lease_until = NULL,
        next_send_at = clock_timestamp() + INTERVAL '60 seconds'
    WHERE id = TRUE;

    IF NOT EXISTS (
        SELECT 1 FROM public.email_campaign_recipients
        WHERE campaign_id = v_campaign_id AND status IN ('pending', 'sending')
    ) THEN
        UPDATE public.email_campaigns
        SET status = CASE WHEN EXISTS (
                SELECT 1 FROM public.email_campaign_recipients
                WHERE campaign_id = v_campaign_id AND status = 'failed'
            ) THEN 'failed' ELSE 'sent' END,
            sent_at = CASE WHEN EXISTS (
                SELECT 1 FROM public.email_campaign_recipients
                WHERE campaign_id = v_campaign_id AND status = 'failed'
            ) THEN NULL ELSE clock_timestamp() END,
            updated_at = clock_timestamp()
        WHERE id = v_campaign_id;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.start_email_campaign(UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pause_email_campaign(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_email_campaign(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pause_email_campaign(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.claim_email_campaign_delivery() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_email_campaign_delivery(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_campaign_delivery() TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_email_campaign_delivery(UUID, TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';