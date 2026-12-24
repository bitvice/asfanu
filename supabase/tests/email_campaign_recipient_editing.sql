-- Run only against an isolated test database after applying all campaign migrations.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
    ('11000000-0000-4000-8000-000000000001', 'edit-operator@example.com'),
    ('11000000-0000-4000-8000-000000000002', 'edit-viewer@example.com');
UPDATE public.profiles SET role = 'operator' WHERE id = '11000000-0000-4000-8000-000000000001';
SELECT set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000001', true);

INSERT INTO public.email_campaigns (id, name, subject, body, consent_confirmed_at, status) VALUES
    ('21000000-0000-4000-8000-000000000001', 'Editable draft', 'Subject', 'Body', NOW(), 'draft'),
    ('21000000-0000-4000-8000-000000000002', 'Editable paused', 'Subject', 'Body', NOW(), 'paused'),
    ('21000000-0000-4000-8000-000000000003', 'In flight', 'Subject', 'Body', NOW(), 'paused'),
    ('21000000-0000-4000-8000-000000000004', 'Running', 'Subject', 'Body', NOW(), 'sending'),
    ('21000000-0000-4000-8000-000000000005', 'Completed', 'Subject', 'Body', NOW(), 'sent'),
    ('21000000-0000-4000-8000-000000000006', 'Failed', 'Subject', 'Body', NOW(), 'failed'),
    ('21000000-0000-4000-8000-000000000007', 'Limit', 'Subject', 'Body', NOW(), 'paused');
INSERT INTO public.email_campaign_recipients (campaign_id, email, name, status, error, smtp_message_id, sent_at) VALUES
    ('21000000-0000-4000-8000-000000000001', 'keep@example.com', 'Original name', 'pending', NULL, NULL, NULL),
    ('21000000-0000-4000-8000-000000000001', 'remove@example.com', NULL, 'pending', NULL, NULL, NULL),
    ('21000000-0000-4000-8000-000000000002', 'sent@example.com', 'Sent', 'sent', NULL, 'smtp-sent', NOW()),
    ('21000000-0000-4000-8000-000000000002', 'failed@example.com', 'Failed', 'failed', 'SMTP error', 'smtp-failed', NULL),
    ('21000000-0000-4000-8000-000000000002', 'old@example.com', NULL, 'pending', NULL, NULL, NULL),
    ('21000000-0000-4000-8000-000000000003', 'inflight@example.com', NULL, 'sending', NULL, NULL, NULL),
    ('21000000-0000-4000-8000-000000000007', 'limit-pending@example.com', NULL, 'pending', NULL, NULL, NULL);
INSERT INTO public.email_campaign_recipients (campaign_id, email, status, smtp_message_id)
SELECT '21000000-0000-4000-8000-000000000007', 'history-' || n || '@example.com', 'sent', 'smtp-' || n
FROM generate_series(1, 999) AS n;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
    v_version TIMESTAMPTZ;
    v_snapshot JSONB;
    v_id UUID;
BEGIN
    IF has_function_privilege('anon', 'public.update_email_campaign_recipients(uuid,jsonb,timestamptz,boolean)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Anonymous access must be revoked';
    END IF;

    SELECT updated_at INTO v_version FROM public.email_campaigns WHERE name = 'Editable draft';
    SELECT to_jsonb(recipient) INTO v_snapshot FROM public.email_campaign_recipients AS recipient WHERE email = 'keep@example.com';
    PERFORM public.update_email_campaign_recipients(
        '21000000-0000-4000-8000-000000000001',
        '[{"email":" KEEP@example.com "},{"email":"new@example.com"},{"email":"new@example.com"}]',
        v_version, TRUE
    );
    IF (SELECT count(*) FROM public.email_campaign_recipients WHERE campaign_id = '21000000-0000-4000-8000-000000000001') <> 2
        OR EXISTS (SELECT 1 FROM public.email_campaign_recipients WHERE email = 'remove@example.com')
        OR (SELECT to_jsonb(recipient) FROM public.email_campaign_recipients AS recipient WHERE email = 'keep@example.com') IS DISTINCT FROM v_snapshot
    THEN RAISE EXCEPTION 'Draft edit must replace pending addresses, deduplicate and preserve retained recipient IDs and metadata'; END IF;
    BEGIN
        PERFORM public.update_email_campaign_recipients(
            '21000000-0000-4000-8000-000000000001', '[{"email":"stale@example.com"}]', v_version, TRUE
        );
        RAISE EXCEPTION 'Stale edits must fail';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Campania a fost modificată între timp.%' THEN RAISE; END IF;
    END;

    SELECT updated_at INTO v_version FROM public.email_campaigns WHERE name = 'Editable paused';
    SELECT jsonb_agg(to_jsonb(recipient) ORDER BY email) INTO v_snapshot
    FROM public.email_campaign_recipients AS recipient
    WHERE campaign_id = '21000000-0000-4000-8000-000000000002' AND status IN ('sent', 'failed');
    PERFORM public.update_email_campaign_recipients(
        '21000000-0000-4000-8000-000000000002',
        '[{"email":"sent@example.com"},{"email":"queued@example.com"}]', v_version, TRUE
    );
    IF (SELECT jsonb_agg(to_jsonb(recipient) ORDER BY email) FROM public.email_campaign_recipients AS recipient
            WHERE campaign_id = '21000000-0000-4000-8000-000000000002' AND status IN ('sent', 'failed')) IS DISTINCT FROM v_snapshot
        OR EXISTS (SELECT 1 FROM public.email_campaign_recipients WHERE email = 'old@example.com')
        OR (SELECT status FROM public.email_campaigns WHERE name = 'Editable paused') <> 'paused'
        OR (SELECT count(*) FROM public.email_campaign_recipients
            WHERE campaign_id = '21000000-0000-4000-8000-000000000002' AND status = 'pending') <> 1
    THEN RAISE EXCEPTION 'Paused edits must preserve all delivery history and must not resend or resume'; END IF;

    DELETE FROM public.email_campaign_recipients
    WHERE campaign_id = '21000000-0000-4000-8000-000000000002' AND status IN ('sent', 'failed');
    IF FOUND THEN RAISE EXCEPTION 'RLS must not allow deleting history'; END IF;

    FOREACH v_id IN ARRAY ARRAY[
        '21000000-0000-4000-8000-000000000004'::uuid,
        '21000000-0000-4000-8000-000000000005'::uuid,
        '21000000-0000-4000-8000-000000000006'::uuid
    ] LOOP
        SELECT updated_at INTO v_version FROM public.email_campaigns WHERE id = v_id;
        BEGIN
            PERFORM public.update_email_campaign_recipients(v_id, '[{"email":"blocked@example.com"}]', v_version, TRUE);
            RAISE EXCEPTION 'Noneditable campaign status must fail';
        EXCEPTION WHEN raise_exception THEN
            IF SQLERRM <> 'Lista poate fi modificată doar în Ciornă sau Pe pauză.' THEN RAISE; END IF;
        END;
    END LOOP;

    SELECT updated_at INTO v_version FROM public.email_campaigns WHERE name = 'In flight';
    BEGIN
        PERFORM public.update_email_campaign_recipients(
            '21000000-0000-4000-8000-000000000003', '[{"email":"blocked@example.com"}]', v_version, TRUE
        );
        RAISE EXCEPTION 'In-flight reservations must block editing';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Un email este încă în curs de trimitere.%' THEN RAISE; END IF;
    END;

    SELECT updated_at INTO v_version FROM public.email_campaigns WHERE name = 'Limit';
    BEGIN
        PERFORM public.update_email_campaign_recipients(
            '21000000-0000-4000-8000-000000000007',
            '[{"email":"new1@example.com"},{"email":"new2@example.com"}]', v_version, TRUE
        );
        RAISE EXCEPTION 'The total including history must not exceed 1000';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'O campanie poate avea maximum 1.000 de destinatari%' THEN RAISE; END IF;
    END;
    IF NOT EXISTS (SELECT 1 FROM public.email_campaign_recipients WHERE email = 'limit-pending@example.com')
        OR EXISTS (SELECT 1 FROM public.email_campaign_recipients WHERE email IN ('new1@example.com', 'new2@example.com'))
    THEN RAISE EXCEPTION 'Rejected edits must roll back both removals and additions'; END IF;

    SELECT updated_at INTO v_version FROM public.email_campaigns WHERE name = 'Editable paused';
    BEGIN
        PERFORM public.update_email_campaign_recipients(
            '21000000-0000-4000-8000-000000000002', '[{"email":"sent@example.com"}]', v_version, TRUE
        );
        RAISE EXCEPTION 'An edit must retain at least one queued recipient';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Păstrați cel puțin o adresă în așteptare.%' THEN RAISE; END IF;
    END;
    BEGIN
        PERFORM public.update_email_campaign_recipients(
            '21000000-0000-4000-8000-000000000002', '[{"email":"queued@example.com"}]', v_version, FALSE
        );
        RAISE EXCEPTION 'Consent must be reconfirmed';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'Confirmați consimțământul pentru lista actualizată.' THEN RAISE; END IF;
    END;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000002', true);
DO $$
BEGIN
    BEGIN
        PERFORM public.update_email_campaign_recipients(
            '21000000-0000-4000-8000-000000000001', '[{"email":"viewer@example.com"}]', NOW(), TRUE
        );
        RAISE EXCEPTION 'Viewers must not be allowed to edit recipients';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'Nu aveți permisiunea de a modifica destinatarii.' THEN RAISE; END IF;
    END;
END;
$$;
RESET ROLE;
ROLLBACK;
