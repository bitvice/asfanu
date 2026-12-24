import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CAMPAIGN_LOGO_CID, type CampaignBodyFormat } from './campaign-content';
import { buildCampaignHtml } from './campaign-html';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function buildCampaignMessage(
  campaign: { subject: string; body: string; body_format?: CampaignBodyFormat },
  { preview = false }: { preview?: boolean } = {}
) {
  const logo = await readFile(path.join(process.cwd(), 'public', 'logo.png'));
  if (campaign.body_format === 'html') {
    const message = buildCampaignHtml(campaign.body, logo, preview);
    return { ...message, subject: campaign.subject, text: message.text || campaign.subject };
  }
  const logoSrc = preview ? `data:image/png;base64,${logo.toString('base64')}` : `cid:${CAMPAIGN_LOGO_CID}`;
  const body = escapeHtml(campaign.body).replace(/\r\n|\r|\n/g, '<br>');

  return {
    subject: campaign.subject,
    text: campaign.body,
    attachments: [{
      filename: 'asfanu-logo.png',
      content: logo,
      contentType: 'image/png',
      contentDisposition: 'inline' as const,
      cid: CAMPAIGN_LOGO_CID,
    }],
    html: `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(campaign.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f7;color:#334155;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f4f7;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px;background-color:#ffffff;border:1px solid #e2e8f0;border-top:4px solid #663399;border-radius:8px;">
          <tr>
            <td style="padding:28px 24px;border-bottom:1px solid #e2e8f0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td width="112" valign="middle">
                    <img src="${logoSrc}" alt="Logo ASFANU" width="96" height="96" style="display:block;width:96px;height:96px;border:0;">
                  </td>
                  <td valign="middle" style="font-family:Arial,Helvetica,sans-serif;">
                    <p style="margin:0 0 6px;font-size:24px;line-height:1.2;font-weight:bold;letter-spacing:1px;color:#663399;">ASFANU</p>
                    <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">Asociația Familiilor Numeroase</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 24px;font-family:Arial,Helvetica,sans-serif;overflow-wrap:anywhere;word-break:break-word;">
              <h1 style="margin:0 0 24px;font-size:22px;line-height:1.4;font-weight:bold;color:#1e293b;">${escapeHtml(campaign.subject)}</h1>
              <div style="font-size:16px;line-height:1.7;color:#334155;">${body}</div>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 24px;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#64748b;">
              ASFANU &middot; Asociația Familiilor Numeroase
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  };
}

