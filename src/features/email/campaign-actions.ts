'use server';

import { z } from 'zod';
import { getCurrentUserProfile } from '@/services/auth.service';
import { canManageCampaigns } from '@/lib/security/permissions';
import { parseEmailCampaignRecipients, type EmailCampaignRecipientInput } from '@/lib/email/recipients';
import { MAX_CAMPAIGN_HTML_BYTES } from '@/lib/email/campaign-content';
import { EmailCampaignConfigurationError } from '@/lib/email/dispatch-config';
import { sanitizeCampaignHtml } from '@/lib/email/campaign-html';
import {
  createEmailCampaign,
  getEmailCampaign,
  getEmailCampaigns,
  startEmailCampaign,
  pauseEmailCampaign,
  sendEmailCampaignTest,
  updateEmailCampaignRecipients,
} from '@/services/email-campaign.service';
import { logAuditEvent } from '@/lib/security/audit';
import { revalidatePath } from 'next/cache';

const campaignInputSchema = z.object({
  name: z.string().trim().min(3).max(200),
  subject: z.string().trim().min(1).max(200).refine((value) => !/[\r\n]/.test(value), 'Subiectul nu poate conține rânduri noi.'),
  body: z.string().trim().min(1).max(MAX_CAMPAIGN_HTML_BYTES),
  bodyFormat: z.enum(['text', 'html']).default('text'),
  recipientsText: z.string().min(1).max(256 * 1024),
  consentConfirmed: z.literal(true),
}).refine((value) => value.bodyFormat === 'html' || value.body.length <= 20000);

async function requireCampaignManager() {
  const profile = await getCurrentUserProfile();
  if (!profile || !canManageCampaigns(profile.role)) {
    throw new Error('Nu aveți permisiunea de a gestiona campanii de email.');
  }
  return profile;
}

export async function fetchEmailCampaignsAction() {
  await requireCampaignManager();
  return getEmailCampaigns();
}

export async function fetchEmailCampaignAction(id: string) {
  await requireCampaignManager();
  if (!z.string().uuid().safeParse(id).success) {
    throw new Error('Identificatorul campaniei nu este valid.');
  }
  return getEmailCampaign(id);
}

export async function createEmailCampaignAction(rawInput: unknown) {
  const profile = await requireCampaignManager();
  const parsed = campaignInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { error: 'Verificați câmpurile obligatorii și confirmați consimțământul pentru destinatari.' };
  }

  const values = parsed.data;
  let recipients: EmailCampaignRecipientInput[];
  let body = values.body;
  try {
    recipients = parseEmailCampaignRecipients(values.recipientsText);
    if (values.bodyFormat === 'html') body = sanitizeCampaignHtml(body);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Lista destinatarilor nu este validă.' };
  }
  const result = await createEmailCampaign({
    name: values.name,
    subject: values.subject,
    body,
    bodyFormat: values.bodyFormat,
    recipients,
  });

  await logAuditEvent({
    userId: profile.id,
    action: 'CREATE_EMAIL_CAMPAIGN',
    entityType: 'email_campaign',
    entityId: result.id,
    metadata: {
      campaign_name: values.name,
      recipient_count: result.recipientCount,
    },
  });

  revalidatePath('/email-campaigns');
  return { success: true, campaignId: result.id };
}

export async function startEmailCampaignAction(id: string, retryFailed = false) {
  const profile = await requireCampaignManager();
  const parsed = z.object({
    id: z.string().uuid(),
    retryFailed: z.boolean(),
  }).safeParse({ id, retryFailed });
  if (!parsed.success) {
    throw new Error('Parametrii de pornire a campaniei nu sunt valizi.');
  }

  try {
    await startEmailCampaign(parsed.data.id, parsed.data.retryFailed);
  } catch (error) {
    if (error instanceof EmailCampaignConfigurationError) {
      return { error: error.message, warning: null };
    }
    throw error;
  }
  const auditSaved = await logAuditEvent({
    userId: profile.id,
    action: 'START_EMAIL_CAMPAIGN',
    entityType: 'email_campaign',
    entityId: id,
    metadata: {
      retry_failed: retryFailed,
      interval_seconds: 60,
    },
  });

  revalidatePath('/email-campaigns');
  revalidatePath(`/email-campaigns/${id}`);
  return { error: null, warning: auditSaved ? null : 'Campania a fost pornită, dar evenimentul nu a putut fi salvat în audit.' };
}

export async function updateEmailCampaignRecipientsAction(rawInput: unknown) {
  const profile = await requireCampaignManager();
  const parsed = z.object({
    id: z.string().uuid(),
    expectedUpdatedAt: z.string().datetime({ offset: true }),
    recipientsText: z.string().min(1).max(256 * 1024),
    consentConfirmed: z.literal(true),
  }).safeParse(rawInput);
  if (!parsed.success) {
    return { error: 'Verificați lista și confirmați consimțământul pentru destinatari.' };
  }

  let recipients;
  try {
    recipients = await updateEmailCampaignRecipients({
      id: parsed.data.id,
      expectedUpdatedAt: parsed.data.expectedUpdatedAt,
      recipients: parseEmailCampaignRecipients(parsed.data.recipientsText),
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Lista destinatarilor nu a putut fi salvată.' };
  }

  const auditSaved = await logAuditEvent({
    userId: profile.id,
    action: 'UPDATE_EMAIL_CAMPAIGN_RECIPIENTS',
    entityType: 'email_campaign',
    entityId: parsed.data.id,
    metadata: { recipient_count: recipients.length },
  });
  revalidatePath('/email-campaigns');
  revalidatePath(`/email-campaigns/${parsed.data.id}`);
  return {
    success: true,
    recipients,
    warning: auditSaved ? null : 'Lista a fost salvată, dar evenimentul nu a putut fi înregistrat în audit.',
  };
}

export async function pauseEmailCampaignAction(id: string) {
  const profile = await requireCampaignManager();
  if (!z.string().uuid().safeParse(id).success) {
    throw new Error('Identificatorul campaniei nu este valid.');
  }
  await pauseEmailCampaign(id);
  const auditSaved = await logAuditEvent({
    userId: profile.id,
    action: 'PAUSE_EMAIL_CAMPAIGN',
    entityType: 'email_campaign',
    entityId: id,
  });
  revalidatePath('/email-campaigns');
  revalidatePath(`/email-campaigns/${id}`);
  return { warning: auditSaved ? null : 'Campania a fost pusă pe pauză, dar evenimentul nu a putut fi salvat în audit.' };
}

export async function sendEmailCampaignTestAction(id: string, targetEmail: string) {
  const profile = await requireCampaignManager();
  const parsed = z.object({
    id: z.string().uuid(),
    targetEmail: z.string().trim().email().max(254),
  }).safeParse({ id, targetEmail });

  if (!parsed.success) {
    throw new Error('Identificatorul campaniei sau adresa de email pentru test nu este validă.');
  }

  const result = await sendEmailCampaignTest(parsed.data.id, parsed.data.targetEmail);
  const auditSaved = await logAuditEvent({
    userId: profile.id,
    action: 'TEST_EMAIL_CAMPAIGN',
    entityType: 'email_campaign',
    entityId: parsed.data.id,
    metadata: {
      target_email: result.sentTo,
      message_id: result.messageId,
    },
  });

  return {
    ...result,
    warning: auditSaved ? null : 'Emailul de test a fost trimis, dar evenimentul nu a putut fi salvat în jurnalul de audit.',
  };
}
