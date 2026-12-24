import { buildCampaignMessage } from '@/lib/email/campaign-message';
import { buildChristmasCampaignTemplate } from '@/lib/email/christmas-template';
import EmailCampaignsClient from './email-campaigns-client';

export default async function EmailCampaignsPage() {
  const [template, christmasTemplate] = await Promise.all([
    buildCampaignMessage({
      subject: 'Mesaj pentru comunitatea ASFANU',
      body: 'Dragi familii,\n\nScrieți aici mesajul campaniei.\n\nCu drag,\nEchipa ASFANU',
    }, { preview: true }),
    buildChristmasCampaignTemplate(),
  ]);
  return <EmailCampaignsClient initialHtml={template.html} christmasTemplate={christmasTemplate} />;
}
