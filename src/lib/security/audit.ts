import { createClient } from '@/lib/supabase/server';

export interface AuditParams {
  userId?: string;
  action:
    | 'READ_CNP'
    | 'EXPORT_REGISTRATIONS'
    | 'CREATE_REGISTRATION'
    | 'UPDATE_REGISTRATION'
    | 'UPDATE_CHILD'
    | 'DELETE_REGISTRATION'
    | 'DELETE_MULTIPLE_REGISTRATIONS'
    | 'IMPORT_EXCEL'
    | 'UPDATE_USER_ROLE'
    | 'CREATE_USER'
    | 'CREATE_CAMPAIGN'
    | 'UPDATE_CAMPAIGN'
    | 'SUBSCRIBE_FAMILY'
    | 'UNSUBSCRIBE_FAMILY'
    | 'SEND_VOUCHER_EMAIL'
    | 'TEST_SMTP_CONNECTION'
    | 'CREATE_EMAIL_CAMPAIGN'
    | 'UPDATE_EMAIL_CAMPAIGN_RECIPIENTS'
    | 'SEND_EMAIL_CAMPAIGN'
    | 'START_EMAIL_CAMPAIGN'
    | 'PAUSE_EMAIL_CAMPAIGN'
    | 'TEST_EMAIL_CAMPAIGN';
  entityType: 'registration' | 'child' | 'user' | 'import' | 'campaign' | 'campaign_subscription' | 'smtp_settings' | 'email_campaign';
  entityId?: string;
  metadata?: Record<string, unknown>;
}

export async function logAuditEvent(params: AuditParams): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase.from('audit_logs').insert({
      user_id: params.userId || user?.id || null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      metadata: params.metadata || {},
    });

    if (error) {
      // Internal logging only (no sensitive data printed)
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
