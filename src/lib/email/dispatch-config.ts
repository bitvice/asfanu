import { getSmtpConfig } from '@/lib/email/smtp-transport';

const configurationMessages = {
  cron: 'Configurați CRON_SECRET (minimum 16 caractere) pentru motorul de campanii.',
  supabaseUrl: 'Motorul de campanii necesită NEXT_PUBLIC_SUPABASE_URL pe server.',
  supabaseRole: 'Motorul de campanii necesită o valoare validă pentru SUPABASE_SERVICE_ROLE_KEY pe server.',
  smtp: 'Parola SMTP nu este configurată pentru motorul de campanii.',
} as const;

export class EmailCampaignConfigurationError extends Error {
  constructor(reason: keyof typeof configurationMessages) {
    super(configurationMessages[reason]);
    this.name = 'EmailCampaignConfigurationError';
  }
}

export function assertEmailCampaignWorkerConfigured() {
  if (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16) {
    throw new EmailCampaignConfigurationError('cron');
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new EmailCampaignConfigurationError('supabaseUrl');
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY
      || /^(your-|placeholder)/.test(process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new EmailCampaignConfigurationError('supabaseRole');
  }
  if (!getSmtpConfig().pass) {
    throw new EmailCampaignConfigurationError('smtp');
  }
}
