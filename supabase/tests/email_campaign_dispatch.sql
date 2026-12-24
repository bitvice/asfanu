-- Run against an isolated test database after applying all email campaign migrations.
BEGIN;

UPDATE public.email_campaign_dispatch_state
SET next_send_at = clock_timestamp() - INTERVAL '1 second',
    recipient_id = NULL, claim_token = NULL, lease_until = NULL;

INSERT INTO auth.users (id, email) VALUES
    ('10000000-0000-4000-8000-000000000001', 'dispatch-operator@example.com'),
    ('10000000-0000-4000-8000-000000000002', 'dispatch-viewer@example.com');
UPDATE public.profiles SET role = 'operator'
WHERE id = '10000000-0000-4000-8000-000000000001';
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

INSERT INTO public.email_campaigns (id, name, subject, body, consent_confirmed_at) VALUES
    ('20000000-0000-4000-8000-000000000001', 'Campaign A', 'A', 'Body A', NOW()),
    ('20000000-0000-4000-8000-000000000002', 'Campaign B', 'B', 'Body B', NOW()),
    ('20000000-0000-4000-8000-000000000003', 'Interrupted', 'C', 'Body C', NOW());
INSERT INTO public.email_campaign_recipients (campaign_id, email) VALUES
    ('20000000-0000-4000-8000-000000000001', 'a1@example.com'),
    ('20000000-0000-4000-8000-000000000001', 'a2@example.com'),
    ('20000000-0000-4000-8000-000000000002', 'b1@example.com'),
    ('20000000-0000-4000-8000-000000000003', 'c1@example.com');

SET LOCAL ROLE authenticated;
SELECT public.start_email_campaign('20000000-0000-4000-8000-000000000001');
DO $$
DECLARE
    v_html UUID;
    v_text UUID;
BEGIN
    v_html := public.create_email_campaign_with_recipients(
        'HTML draft', 'HTML', '<p>HTML draft</p>', '[{"email":"html@example.com"}]', 'html'
    );
    v_text := public.create_email_campaign_with_recipients(
        'Legacy draft', 'Text', 'Text draft', '[{"email":"text@example.com"}]'
    );
    IF (SELECT body_format FROM public.email_campaigns WHERE id = v_html) <> 'html'
        OR (SELECT body_format FROM public.email_campaigns WHERE id = v_text) <> 'text'
    THEN RAISE EXCEPTION 'Creation must preserve HTML format and legacy RPC compatibility'; END IF;
END;
$$;
RESET ROLE;
UPDATE public.email_campaigns SET body_format = 'html', body = '<p>Body B</p>'
WHERE id = '20000000-0000-4000-8000-000000000002';

DO $$
DECLARE
    v_delivery JSONB;
    v_other JSONB;
    v_old_token UUID;
BEGIN
    IF has_function_privilege('authenticated', 'public.claim_email_campaign_delivery()', 'EXECUTE')
        OR has_table_privilege('authenticated', 'public.email_campaign_dispatch_state', 'UPDATE')
        OR has_function_privilege('anon', 'public.start_email_campaign(uuid,boolean)', 'EXECUTE')
    THEN RAISE EXCEPTION 'Worker privileges are too broad'; END IF;

    v_delivery := public.claim_email_campaign_delivery();
    IF v_delivery->>'email' IS DISTINCT FROM 'a1@example.com' THEN
        RAISE EXCEPTION 'Must claim one recipient only from the started campaign';
    END IF;
    IF v_delivery->>'bodyFormat' IS DISTINCT FROM 'text' THEN
        RAISE EXCEPTION 'Legacy campaigns must keep the text format in delivery claims';
    END IF;
    v_other := public.claim_email_campaign_delivery();
    IF v_other IS NOT NULL THEN RAISE EXCEPTION 'An active lease must prevent another send'; END IF;

    PERFORM public.start_email_campaign('20000000-0000-4000-8000-000000000001', true);
    IF (SELECT status FROM public.email_campaign_recipients WHERE email = 'a1@example.com') <> 'sending'
    THEN RAISE EXCEPTION 'Duplicate start must not reset an active recipient'; END IF;

    PERFORM public.finish_email_campaign_delivery((v_delivery->>'claimToken')::uuid, NULL, 'smtp-a1');
    IF NOT EXISTS (
        SELECT 1 FROM public.email_campaign_recipients AS recipient
        CROSS JOIN public.email_campaign_dispatch_state AS state
        WHERE recipient.email = 'a1@example.com'
            AND recipient.status = 'sent' AND recipient.smtp_message_id = 'smtp-a1'
            AND state.next_send_at >= recipient.sent_at + INTERVAL '60 seconds'
    ) THEN RAISE EXCEPTION 'Cooldown must preserve at least a full 60 seconds after SMTP completion'; END IF;

    PERFORM public.start_email_campaign('20000000-0000-4000-8000-000000000002');
    UPDATE public.email_campaign_dispatch_state SET next_send_at = clock_timestamp() + INTERVAL '59 seconds';
    IF public.claim_email_campaign_delivery() IS NOT NULL THEN
        RAISE EXCEPTION 'Other campaigns must not bypass the global cooldown';
    END IF;

    UPDATE public.email_campaign_dispatch_state SET next_send_at = clock_timestamp() - INTERVAL '1 second';
    v_delivery := public.claim_email_campaign_delivery();
    IF v_delivery->>'email' IS DISTINCT FROM 'b1@example.com' THEN
        RAISE EXCEPTION 'An unserved active campaign must get its turn';
    END IF;
    IF v_delivery->>'bodyFormat' IS DISTINCT FROM 'html'
        OR v_delivery->>'body' IS DISTINCT FROM '<p>Body B</p>' THEN
        RAISE EXCEPTION 'Delivery claims must preserve the complete HTML content and format';
    END IF;
    PERFORM public.finish_email_campaign_delivery((v_delivery->>'claimToken')::uuid, NULL, 'smtp-b1');
    IF (SELECT status FROM public.email_campaigns WHERE name = 'Campaign B') <> 'sent'
    THEN RAISE EXCEPTION 'Completed campaigns must be finalized'; END IF;

    PERFORM public.pause_email_campaign('20000000-0000-4000-8000-000000000001');
    UPDATE public.email_campaign_dispatch_state SET next_send_at = clock_timestamp() - INTERVAL '1 second';
    IF public.claim_email_campaign_delivery() IS NOT NULL THEN
        RAISE EXCEPTION 'Draft and paused campaigns must not be sent';
    END IF;
    PERFORM public.start_email_campaign('20000000-0000-4000-8000-000000000001');
    v_delivery := public.claim_email_campaign_delivery();
    IF v_delivery->>'email' IS DISTINCT FROM 'a2@example.com' THEN
        RAISE EXCEPTION 'Resume must continue at the next unsent recipient';
    END IF;
    PERFORM public.pause_email_campaign('20000000-0000-4000-8000-000000000001');
    PERFORM public.finish_email_campaign_delivery((v_delivery->>'claimToken')::uuid, 'SMTP failed');
    IF (SELECT status FROM public.email_campaigns WHERE name = 'Campaign A') <> 'failed'
    THEN RAISE EXCEPTION 'Last recipient failure must finalize even a paused campaign'; END IF;
    UPDATE public.email_campaign_dispatch_state SET next_send_at = clock_timestamp() - INTERVAL '1 second';
    IF public.claim_email_campaign_delivery() IS NOT NULL THEN
        RAISE EXCEPTION 'Failures must not be retried automatically';
    END IF;

    PERFORM public.start_email_campaign('20000000-0000-4000-8000-000000000001', true);
    v_delivery := public.claim_email_campaign_delivery();
    IF v_delivery->>'email' IS DISTINCT FROM 'a2@example.com' THEN
        RAISE EXCEPTION 'Retry must not resend previously successful emails';
    END IF;
    PERFORM public.finish_email_campaign_delivery((v_delivery->>'claimToken')::uuid, NULL, 'smtp-a2');

    PERFORM public.start_email_campaign('20000000-0000-4000-8000-000000000003');
    UPDATE public.email_campaign_dispatch_state SET next_send_at = clock_timestamp() - INTERVAL '1 second';
    v_delivery := public.claim_email_campaign_delivery();
    v_old_token := (v_delivery->>'claimToken')::uuid;
    UPDATE public.email_campaign_dispatch_state SET lease_until = clock_timestamp() - INTERVAL '1 second';
    IF public.claim_email_campaign_delivery() IS NOT NULL THEN
        RAISE EXCEPTION 'Lease recovery must not resend the uncertain recipient';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.email_campaign_recipients
        WHERE email = 'c1@example.com' AND status = 'failed' AND error LIKE '%incert%'
    ) THEN RAISE EXCEPTION 'Interrupted deliveries must have an explicit uncertain-result error'; END IF;
    BEGIN
        PERFORM public.finish_email_campaign_delivery(v_old_token);
        RAISE EXCEPTION 'Expired tokens must be rejected';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'Rezervarea trimiterii nu mai este validă.' THEN RAISE; END IF;
    END;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
    BEGIN
        PERFORM public.start_email_campaign('20000000-0000-4000-8000-000000000001');
        RAISE EXCEPTION 'Viewers must not be allowed to start campaigns';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'Nu aveți permisiunea de a porni campanii de email.' THEN RAISE; END IF;
    END;
END;
$$;
RESET ROLE;
ROLLBACK;
