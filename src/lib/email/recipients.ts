import { z } from 'zod';

export interface EmailCampaignRecipientInput {
  email: string;
  name: string | null;
}

const emailSchema = z.string().email().max(254);
const MAX_RECIPIENTS = 1000;

export function parseEmailCampaignRecipients(text: string): EmailCampaignRecipientInput[] {
  const rows = text.split(/\r\n|\r|\n/);
  const recipients = new Map<string, EmailCampaignRecipientInput>();

  for (let index = 0; index < rows.length; index++) {
    const email = rows[index].trim().toLowerCase();
    if (!email) continue;
    if (!emailSchema.safeParse(email).success) {
      throw new Error(`Adresa de email de pe rândul ${index + 1} nu este validă. Introduceți o singură adresă pe rând.`);
    }

    recipients.set(email, { email, name: null });

    if (recipients.size > MAX_RECIPIENTS) {
      throw new Error(`O campanie poate avea maximum ${MAX_RECIPIENTS} destinatari.`);
    }
  }

  if (recipients.size === 0) {
    throw new Error('Introduceți cel puțin o adresă de email în lista destinatarilor.');
  }

  return Array.from(recipients.values());
}
