CREATE POLICY "Pending recipients deletable from editable campaigns"
    ON public.email_campaign_recipients FOR DELETE TO authenticated
    USING (
        public.get_current_user_role() IN ('admin', 'operator')
        AND status = 'pending'
        AND EXISTS (
            SELECT 1 FROM public.email_campaigns AS campaign
            WHERE campaign.id = campaign_id AND campaign.status IN ('draft', 'paused')
        )
    );
GRANT DELETE ON public.email_campaign_recipients TO authenticated;

CREATE FUNCTION public.update_email_campaign_recipients(
    p_campaign_id UUID,
    p_recipients JSONB,
    p_expected_updated_at TIMESTAMPTZ,
    p_consent_confirmed BOOLEAN
)
RETURNS SETOF public.email_campaign_recipients
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_campaign public.email_campaigns%ROWTYPE;
    v_emails TEXT[];
BEGIN
    IF auth.uid() IS NULL OR public.get_current_user_role() IS NULL
        OR public.get_current_user_role() NOT IN ('admin', 'operator') THEN
        RAISE EXCEPTION 'Nu aveți permisiunea de a modifica destinatarii.';
    END IF;
    IF p_consent_confirmed IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Confirmați consimțământul pentru lista actualizată.';
    END IF;
    IF jsonb_typeof(p_recipients) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Lista destinatarilor nu este validă.';
    END IF;
    IF jsonb_array_length(p_recipients) NOT BETWEEN 1 AND 1000 THEN
        RAISE EXCEPTION 'Introduceți între 1 și 1.000 de destinatari.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_recipients) AS item
        WHERE jsonb_typeof(item) IS DISTINCT FROM 'object'
            OR jsonb_typeof(item->'email') IS DISTINCT FROM 'string'
            OR length(btrim(item->>'email')) > 254
            OR btrim(item->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    ) THEN
        RAISE EXCEPTION 'Lista conține o adresă de email invalidă.';
    END IF;

    -- Use the same campaign lock as start, pause and delivery operations.
    SELECT * INTO v_campaign FROM public.email_campaigns
    WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campania de email nu a fost găsită.';
    END IF;
    IF v_campaign.status NOT IN ('draft', 'paused') THEN
        RAISE EXCEPTION 'Lista poate fi modificată doar în Ciornă sau Pe pauză.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.email_campaign_recipients
        WHERE campaign_id = p_campaign_id AND status = 'sending'
    ) THEN
        RAISE EXCEPTION 'Un email este încă în curs de trimitere. Așteptați finalizarea și reîncercați.';
    END IF;
    IF v_campaign.updated_at IS DISTINCT FROM p_expected_updated_at THEN
        RAISE EXCEPTION 'Campania a fost modificată între timp. Închideți editorul și redeschideți lista înainte de a salva.';
    END IF;

    SELECT array_agg(DISTINCT lower(btrim(item->>'email'))) INTO v_emails
    FROM jsonb_array_elements(p_recipients) AS item;

    DELETE FROM public.email_campaign_recipients
    WHERE campaign_id = p_campaign_id AND status = 'pending'
        AND NOT (email = ANY(v_emails));

    INSERT INTO public.email_campaign_recipients (campaign_id, email)
    SELECT p_campaign_id, email FROM unnest(v_emails) AS email
    ON CONFLICT (campaign_id, email) DO NOTHING;

    IF (SELECT count(*) FROM public.email_campaign_recipients WHERE campaign_id = p_campaign_id) > 1000 THEN
        RAISE EXCEPTION 'O campanie poate avea maximum 1.000 de destinatari, inclusiv istoricul trimiterilor.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.email_campaign_recipients
        WHERE campaign_id = p_campaign_id AND status = 'pending'
    ) THEN
        RAISE EXCEPTION 'Păstrați cel puțin o adresă în așteptare. Destinatarii deja procesați nu sunt retrimiși automat.';
    END IF;

    UPDATE public.email_campaigns
    SET consent_confirmed_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE id = p_campaign_id;

    RETURN QUERY SELECT * FROM public.email_campaign_recipients
    WHERE campaign_id = p_campaign_id ORDER BY email;
END;
$$;

REVOKE ALL ON FUNCTION public.update_email_campaign_recipients(UUID, JSONB, TIMESTAMPTZ, BOOLEAN)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_email_campaign_recipients(UUID, JSONB, TIMESTAMPTZ, BOOLEAN)
    TO authenticated;

NOTIFY pgrst, 'reload schema';