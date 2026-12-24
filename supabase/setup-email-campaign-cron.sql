-- Run once as the database owner after creating both named secrets in Supabase Vault.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$
DECLARE
    v_url TEXT;
    v_secret TEXT;
BEGIN
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets
    WHERE name = 'email_campaign_app_url';
    SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets
    WHERE name = 'email_campaign_cron_secret';
    IF v_url IS NULL OR v_url !~ '^https://[^/]+$' THEN
        RAISE EXCEPTION 'Configurați în Vault email_campaign_app_url: URL HTTPS de producție, fără cale sau slash final.';
    END IF;
    IF v_secret IS NULL OR LENGTH(v_secret) < 16 THEN
        RAISE EXCEPTION 'Configurați în Vault email_campaign_cron_secret, identic cu CRON_SECRET din Vercel.';
    END IF;
END;
$$;

SELECT cron.schedule(
    'asfanu-email-campaigns',
    '10 seconds',
    $job$
    SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets
                WHERE name = 'email_campaign_app_url') || '/api/cron/email-campaigns',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (
                SELECT decrypted_secret FROM vault.decrypted_secrets
                WHERE name = 'email_campaign_cron_secret'
            )
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 65000
    )
    WHERE EXISTS (
        SELECT 1 FROM public.email_campaign_dispatch_state
        WHERE (recipient_id IS NOT NULL AND lease_until <= clock_timestamp())
            OR (recipient_id IS NULL AND next_send_at <= clock_timestamp()
                AND EXISTS (SELECT 1 FROM public.email_campaigns WHERE status = 'sending'))
    );
    $job$
);
