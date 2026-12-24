import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sanitizeCampaignHtml } from './campaign-html';

export async function buildChristmasCampaignTemplate() {
  const banner = await readFile(path.join(process.cwd(), 'public', 'email-campaigns', 'christmas-2026.jpg'));
  const bannerSrc = `data:image/jpeg;base64,${banner.toString('base64')}`;

  return {
    name: 'Crăciun 2026 – Parteneri ASFANU',
    subject: 'Crăciun binecuvântat și un an 2027 plin de bine împreună!',
    body: sanitizeCampaignHtml(`<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Crăciun 2026 – ASFANU</title>
  <style type="text/css">
    @media only screen and (max-width:480px) {
      .christmas-message { padding-left:16px !important; padding-right:16px !important; }
      .christmas-wish { padding:16px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f5f0e8;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f0e8;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px;table-layout:fixed;background-color:#fffdf9;border:1px solid #e8ddcb;border-top:4px solid #a87b3d;">
          <tr>
            <td style="padding:0;">
              <img src="${bannerSrc}" alt="Crăciun fericit! – ASFANU, Asociația Familiilor Numeroase. Familii numeroase, bucurii pe măsură." width="640" style="display:block;width:100%;max-width:640px;height:auto;border:0;">
            </td>
          </tr>
          <tr>
            <td id="christmas-message" class="christmas-message" style="padding:28px 24px 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.8;color:#403b35;overflow-wrap:anywhere;word-break:break-word;">
              <p style="margin:0 0 20px;font-weight:bold;color:#214b3a;">Dragi parteneri,</p>
              <p style="margin:0 0 20px;">În prag de sărbători, vă mulțumim că ați ales să fiți alături de ASFANU și de comunitatea familiilor numeroase.</p>
              <p style="margin:0 0 20px;">Prin implicarea și generozitatea dumneavoastră, am reușit să aducem bucurie în viețile multor familii și să construim o comunitate în care solidaritatea și sprijinul reciproc se traduc în fapte.</p>
              <p style="margin:0 0 20px;">Ne bucurăm să avem alături oameni care cred, asemenea nouă, în valoarea familiei și în puterea binelui făcut împreună.</p>
              <p class="christmas-wish" style="margin:0 0 24px;padding:20px;border-left:3px solid #a87b3d;background-color:#f6f0e5;">Vă dorim un Crăciun binecuvântat, în care bucuria Nașterii Domnului nostru Iisus Hristos să vă aducă pace și împlinire alături de cei dragi, iar anul 2027 să ne ofere cât mai multe oportunități de a face lucruri bune împreună!</p>
              <p style="margin:0;">Cu recunoștință,<br><strong style="color:#214b3a;">Echipa ASFANU – Asociația Familiilor Numeroase</strong></p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:8px 24px;border-top:1px solid #e8ddcb;background-color:#f6f0e5;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#6b6258;">
              <a href="https://www.asfanu.ro" style="display:inline-block;padding:12px 8px;color:#6b6258;text-decoration:underline;">www.asfanu.ro</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`),
  };
}
