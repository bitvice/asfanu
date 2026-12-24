import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSmtpTransport, getSmtpConfig } from '@/lib/email/smtp-transport';
import { assertEmailCampaignWorkerConfigured } from '@/lib/email/dispatch-config';
import { buildCampaignMessage } from '@/lib/email/campaign-message';

const deliverySchema = z.object({
  recipientId: z.string().uuid(),
  campaignId: z.string().uuid(),
  claimToken: z.string().uuid(),
  email: z.string().email(),
  subject: z.string(),
  body: z.string(),
  bodyFormat: z.enum(['text', 'html']).default('text'),
});

export async function dispatchNextEmailCampaignMessage() {
  assertEmailCampaignWorkerConfigured();
  const supabase = createAdminClient();
  const { data, error: claimError } = await supabase.rpc('claim_email_campaign_delivery');
  if (claimError) {
    throw new Error(`Nu s-a putut rezerva emailul următor: ${claimError.message}`);
  }
  if (data === null) return { status: 'idle' as const };

  const delivery = deliverySchema.parse(data);
  let sendError: string | null = null;
  let messageId: string | null = null;
  try {
    const transport = createSmtpTransport({
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 20000,
    });
    const info = await transport.sendMail({
      from: getSmtpConfig().from,
      to: delivery.email,
      ...await buildCampaignMessage({ ...delivery, body_format: delivery.bodyFormat }),
    });
    if (info.accepted.length === 0 || info.rejected.length > 0) {
      throw new Error('Serverul SMTP nu a acceptat destinatarul.');
    }
    messageId = info.messageId;
  } catch (error) {
    sendError = error instanceof Error ? error.message : 'Eroare necunoscută SMTP.';
  }

  // Persist separately: a DB failure after SMTP acceptance must never trigger a resend.
  const { error: finishError } = await supabase.rpc('finish_email_campaign_delivery', {
    p_claim_token: delivery.claimToken,
    p_error: sendError,
    p_message_id: messageId,
  });
  if (finishError) {
    throw new Error(`Rezultatul SMTP nu a putut fi salvat. Verificați trimiterea înainte de reîncercare: ${finishError.message}`);
  }

  return {
    status: sendError === null ? 'sent' as const : 'failed' as const,
    campaignId: delivery.campaignId,
    recipientId: delivery.recipientId,
  };
}
