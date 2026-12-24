import { createClient } from '@/lib/supabase/server';
import { createSmtpTransport, getSmtpConfig } from '@/lib/email/smtp-transport';
import type { EmailCampaignRecipientInput } from '@/lib/email/recipients';
import { buildCampaignMessage } from '@/lib/email/campaign-message';
import type { CampaignBodyFormat } from '@/lib/email/campaign-content';
import { assertEmailCampaignWorkerConfigured } from '@/lib/email/dispatch-config';
import type { Database } from '@/types/database.types';

interface EmailCampaignStats {
  campaign_id: string;
  total: number;
  sent: number;
  failed: number;
  pending: number;
}

export async function createEmailCampaign(params: {
  name: string;
  subject: string;
  body: string;
  bodyFormat?: CampaignBodyFormat;
  recipients: EmailCampaignRecipientInput[];
}) {
  const supabase = await createClient();
  const { data: campaignId, error } = await supabase.rpc('create_email_campaign_with_recipients', {
    p_name: params.name,
    p_subject: params.subject,
    p_body: params.body,
    p_body_format: params.bodyFormat || 'text',
    p_recipients: params.recipients,
  });

  if (error || !campaignId) {
    throw new Error(`Eroare la crearea campaniei: ${error?.message || 'Campania nu a fost salvată.'}`);
  }

  return { id: campaignId, recipientCount: params.recipients.length };
}

export async function getEmailCampaigns() {
  const supabase = await createClient();
  const { data: campaigns, error } = await supabase
    .from('email_campaigns')
    .select('id, name, subject, status, created_at, sent_at')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(`Eroare la preluarea campaniilor de email: ${error.message}`);
  }

  const { data: stats, error: statsError } = await supabase.rpc('get_email_campaign_stats');

  if (statsError) {
    throw new Error(`Eroare la preluarea statisticilor campaniilor: ${statsError.message}`);
  }

  const statsByCampaign = new Map<string, Omit<EmailCampaignStats, 'campaign_id'>>();
  for (const row of (stats || []) as EmailCampaignStats[]) {
    statsByCampaign.set(row.campaign_id, {
      total: Number(row.total),
      sent: Number(row.sent),
      failed: Number(row.failed),
      pending: Number(row.pending),
    });
  }

  return (campaigns || []).map((campaign) => ({
    ...campaign,
    stats: statsByCampaign.get(campaign.id) || { total: 0, sent: 0, failed: 0, pending: 0 },
  }));
}

export async function updateEmailCampaignRecipients(params: {
  id: string;
  recipients: EmailCampaignRecipientInput[];
  expectedUpdatedAt: string;
}): Promise<Database['public']['Tables']['email_campaign_recipients']['Row'][]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('update_email_campaign_recipients', {
    p_campaign_id: params.id,
    p_recipients: params.recipients,
    p_expected_updated_at: params.expectedUpdatedAt,
    p_consent_confirmed: true,
  });
  if (error || !data) {
    throw new Error(`Lista destinatarilor nu a fost salvată: ${error?.message || 'Lipsește rezultatul actualizării.'}`);
  }
  return data;
}

export async function getEmailCampaign(id: string) {
  const supabase = await createClient();
  const { data: campaign, error: campaignError } = await supabase
    .from('email_campaigns')
    .select('*')
    .eq('id', id)
    .single();

  if (campaignError || !campaign) {
    throw new Error('Campania de email nu a fost găsită.');
  }

  const { data: recipients, error: recipientsError } = await supabase
    .from('email_campaign_recipients')
    .select('*')
    .eq('campaign_id', id)
    .order('email', { ascending: true })
    .limit(1000);

  if (recipientsError) {
    throw new Error(`Eroare la preluarea destinatarilor: ${recipientsError.message}`);
  }

  return {
    ...campaign,
    recipients: recipients || [],
    previewHtml: (await buildCampaignMessage(campaign, { preview: true })).html,
    previewFrom: getSmtpConfig().from,
  };
}

export async function sendEmailCampaignTest(id: string, targetEmail: string) {
  const supabase = await createClient();
  const { data: campaign, error } = await supabase
    .from('email_campaigns')
    .select('subject, body, body_format')
    .eq('id', id)
    .single();

  if (error || !campaign) {
    throw new Error('Campania de email nu a fost găsită.');
  }

  const transport = createSmtpTransport();
  const info = await transport.sendMail({
    from: getSmtpConfig().from,
    to: targetEmail,
    ...await buildCampaignMessage(campaign),
  });

  if (info.accepted.length === 0 || info.rejected.length > 0) {
    throw new Error('Serverul SMTP nu a acceptat emailul de test.');
  }

  return { sentTo: targetEmail, messageId: info.messageId };
}

export async function startEmailCampaign(id: string, retryFailed = false) {
  assertEmailCampaignWorkerConfigured();
  const supabase = await createClient();
  const { error } = await supabase.rpc('start_email_campaign', {
    p_campaign_id: id,
    p_retry_failed: retryFailed,
  });
  if (error) {
    throw new Error(`Nu s-a putut porni campania: ${error.message}`);
  }
}

export async function pauseEmailCampaign(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('pause_email_campaign', { p_campaign_id: id });
  if (error) {
    throw new Error(`Nu s-a putut pune campania pe pauză: ${error.message}`);
  }
}
