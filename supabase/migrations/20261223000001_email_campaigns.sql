CREATE TABLE IF NOT EXISTS public.email_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'sending', 'sent', 'failed')),
    consent_confirmed_at TIMESTAMPTZ NOT NULL,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.email_campaign_recipients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.email_campaigns(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    name TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
    error TEXT,
    sent_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (campaign_id, email)
);

CREATE INDEX IF NOT EXISTS idx_email_campaigns_created_at
    ON public.email_campaigns(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_campaign_recipients_status
    ON public.email_campaign_recipients(campaign_id, status);

ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_campaign_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Email campaigns viewable by campaign managers" ON public.email_campaigns;
CREATE POLICY "Email campaigns viewable by campaign managers"
    ON public.email_campaigns FOR SELECT TO authenticated
    USING (public.get_current_user_role() IN ('admin', 'operator'));
DROP POLICY IF EXISTS "Email campaigns creatable by campaign managers" ON public.email_campaigns;
CREATE POLICY "Email campaigns creatable by campaign managers"
    ON public.email_campaigns FOR INSERT TO authenticated
    WITH CHECK (public.get_current_user_role() IN ('admin', 'operator'));
DROP POLICY IF EXISTS "Email campaigns updatable by campaign managers" ON public.email_campaigns;
CREATE POLICY "Email campaigns updatable by campaign managers"
    ON public.email_campaigns FOR UPDATE TO authenticated
    USING (public.get_current_user_role() IN ('admin', 'operator'));

DROP POLICY IF EXISTS "Email campaign recipients viewable by campaign managers" ON public.email_campaign_recipients;
CREATE POLICY "Email campaign recipients viewable by campaign managers"
    ON public.email_campaign_recipients FOR SELECT TO authenticated
    USING (public.get_current_user_role() IN ('admin', 'operator'));
DROP POLICY IF EXISTS "Email campaign recipients creatable by campaign managers" ON public.email_campaign_recipients;
CREATE POLICY "Email campaign recipients creatable by campaign managers"
    ON public.email_campaign_recipients FOR INSERT TO authenticated
    WITH CHECK (public.get_current_user_role() IN ('admin', 'operator'));
DROP POLICY IF EXISTS "Email campaign recipients updatable by campaign managers" ON public.email_campaign_recipients;
CREATE POLICY "Email campaign recipients updatable by campaign managers"
    ON public.email_campaign_recipients FOR UPDATE TO authenticated
    USING (public.get_current_user_role() IN ('admin', 'operator'));

GRANT SELECT, INSERT, UPDATE ON public.email_campaigns TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.email_campaign_recipients TO authenticated;
GRANT ALL ON public.email_campaigns TO service_role;
GRANT ALL ON public.email_campaign_recipients TO service_role;

CREATE OR REPLACE FUNCTION public.create_email_campaign_with_recipients(
    p_name TEXT,
    p_subject TEXT,
    p_body TEXT,
    p_recipients JSONB
) RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_campaign_id UUID;
BEGIN
    IF public.get_current_user_role() NOT IN ('admin', 'operator') THEN
        RAISE EXCEPTION 'Nu aveți permisiunea de a crea campanii de email.';
    END IF;

    IF jsonb_typeof(p_recipients) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Lista destinatarilor trebuie să fie un array JSON.';
    END IF;

    INSERT INTO public.email_campaigns (
        name, subject, body, consent_confirmed_at, created_by
    ) VALUES (
        p_name, p_subject, p_body, NOW(), auth.uid()
    )
    RETURNING id INTO v_campaign_id;

    INSERT INTO public.email_campaign_recipients (campaign_id, email, name)
    SELECT v_campaign_id, recipient.email, recipient.name
    FROM jsonb_to_recordset(p_recipients) AS recipient(email TEXT, name TEXT);

    RETURN v_campaign_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_email_campaign_with_recipients(TEXT, TEXT, TEXT, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_email_campaign_stats()
RETURNS TABLE (
    campaign_id UUID,
    total BIGINT,
    sent BIGINT,
    failed BIGINT,
    pending BIGINT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
    SELECT
        campaign.id,
        COUNT(recipient.id),
        COUNT(recipient.id) FILTER (WHERE recipient.status = 'sent'),
        COUNT(recipient.id) FILTER (WHERE recipient.status = 'failed'),
        COUNT(recipient.id) FILTER (WHERE recipient.status IN ('pending', 'sending'))
    FROM public.email_campaigns AS campaign
    LEFT JOIN public.email_campaign_recipients AS recipient
        ON recipient.campaign_id = campaign.id
    WHERE public.get_current_user_role() IN ('admin', 'operator')
    GROUP BY campaign.id, campaign.created_at
    ORDER BY campaign.created_at DESC
    LIMIT 100;
$$;

GRANT EXECUTE ON FUNCTION public.get_email_campaign_stats() TO authenticated;

NOTIFY pgrst, 'reload schema';
