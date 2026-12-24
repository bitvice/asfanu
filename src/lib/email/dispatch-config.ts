import { getSmtpConfig } from '@/lib/email/smtp-transport';

export function assertEmailCampaignWorkerConfigured() {
  if (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16) {
    throw new Error('Configurați CRON_SECRET (minimum 16 caractere) pentru motorul de campanii.');
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY
      || /^(your-|placeholder)/.test(process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error('Motorul de campanii necesită NEXT_PUBLIC_SUPABASE_URL și SUPABASE_SERVICE_ROLE_KEY pe server.');
  }
  if (!getSmtpConfig().pass) {
    throw new Error('Parola SMTP nu este configurată pentru motorul de campanii.');
  }
}
