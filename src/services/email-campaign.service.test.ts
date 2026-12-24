import { beforeEach, describe, expect, it, vi } from 'vitest';
import nodemailer from 'nodemailer';
import { buildCampaignMessage } from '@/lib/email/campaign-message';
import { getEmailCampaign, sendEmailCampaignTest, updateEmailCampaignRecipients } from './email-campaign.service';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  single: vi.fn(),
  order: vi.fn(),
  sendMail: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ from: mocks.from, rpc: mocks.rpc })),
}));

vi.mock('@/lib/email/smtp-transport', () => ({
  getSmtpConfig: () => ({ from: 'ASFANU <sender@example.com>' }),
  createSmtpTransport: () => ({ sendMail: mocks.sendMail }),
}));

describe('email campaign preview and test delivery', () => {
  const campaign = {
    id: 'campaign-id',
    subject: 'Mesaj & urări',
    body: 'Bună ziua!\n<script>alert("test")</script>\nVă mulțumim.',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.single.mockResolvedValue({ data: campaign, error: null });
    mocks.order.mockReturnValue({
      limit: vi.fn(async () => ({ data: [], error: null })),
    });
    mocks.from.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ single: mocks.single, order: mocks.order })),
      })),
    });
    mocks.sendMail.mockResolvedValue({
      messageId: 'message-id',
      accepted: ['test@example.com'],
      rejected: [],
    });
  });

  it('previews the same template and embedded logo sent to the test address without changing recipients', async () => {
    const preview = await getEmailCampaign(campaign.id);
    mocks.from.mockClear();

    await expect(sendEmailCampaignTest(campaign.id, 'test@example.com')).resolves.toEqual({
      sentTo: 'test@example.com',
      messageId: 'message-id',
    });

    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    const message = await buildCampaignMessage(campaign);
    expect(mocks.sendMail).toHaveBeenCalledWith({
      from: preview.previewFrom,
      to: 'test@example.com',
      ...message,
    });
    const [logo] = message.attachments;
    expect(preview.previewHtml).toBe(message.html.replace(
      `cid:${logo.cid}`,
      `data:image/png;base64,${logo.content.toString('base64')}`
    ));
    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(mocks.from).toHaveBeenCalledWith('email_campaigns');
  });

  it('keeps newlines and treats body markup as text in both preview and delivery', async () => {
    const message = await buildCampaignMessage(campaign);

    expect(message.text).toBe(campaign.body);
    expect(message.html).toContain('Bună ziua!<br>&lt;script&gt;alert(&quot;test&quot;)&lt;/script&gt;<br>Vă mulțumim.');
    expect(message.html).toContain('<title>Mesaj &amp; urări</title>');
    expect(message.html).not.toContain('<script>');
  });

  it('builds a multipart email with the actual ASFANU logo attached inline', async () => {
    const message = await buildCampaignMessage(campaign);
    const [logo] = message.attachments;
    expect(logo.content.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(message.html).toContain(`src="cid:${logo.cid}"`);
    const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const info = await transport.sendMail({
      from: 'sender@example.com',
      to: 'recipient@example.com',
      ...message,
    });
    const mime = info.message.toString();
    expect(mime).toContain('multipart/related');
    expect(mime).toContain('multipart/alternative');
    expect(mime).toContain(`Content-ID: <${logo.cid}>`);
    expect(mime).toContain('Content-Type: image/png; name=asfanu-logo.png');
    expect(mime).toContain('Content-Disposition: inline; filename=asfanu-logo.png');
  });

  it('sends and previews custom full HTML with the logo and an additional embedded image', async () => {
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const custom = {
      ...campaign,
      body_format: 'html' as const,
      body: `<html><head><style>.message { color: purple; }</style></head><body style="background:#fff"><table><tr><td class="message">Mesaj personalizat</td></tr></table><img src="cid:asfanu-logo@asfanu.ro" alt="Logo"><img src="${image}" alt="Fotografie"><img src="${image}" alt="Aceeași fotografie"></body></html>`,
    };
    mocks.single.mockResolvedValue({ data: custom, error: null });
    const preview = await getEmailCampaign(custom.id);
    await sendEmailCampaignTest(custom.id, 'test@example.com');
    const message = await buildCampaignMessage(custom);
    expect(mocks.sendMail).toHaveBeenCalledWith(expect.objectContaining(message));
    expect(message.attachments).toHaveLength(2);
    expect(message.html).toContain('<style>.message { color: purple; }</style>');
    expect(message.html).toContain('class="message"');
    expect(message.html).not.toContain('<h1');
    expect(message.text).toContain('Mesaj personalizat');
    expect(message.text).not.toContain('<table');
    expect(message.html).toContain(`src="cid:${message.attachments[1].cid}"`);
    expect(preview.previewHtml).toContain(image);
    expect(preview.previewHtml).not.toContain('src="cid:');
  });

  it('does not send a test if the campaign cannot be loaded', async () => {
    mocks.single.mockResolvedValue({ data: null, error: { message: 'Not found' } });

    await expect(sendEmailCampaignTest(campaign.id, 'test@example.com')).rejects.toThrow('nu a fost găsită');
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('surfaces SMTP errors and rejected recipients', async () => {
    mocks.sendMail.mockRejectedValueOnce(new Error('SMTP unavailable'));
    await expect(sendEmailCampaignTest(campaign.id, 'test@example.com')).rejects.toThrow('SMTP unavailable');

    mocks.sendMail.mockResolvedValueOnce({ accepted: [], rejected: ['test@example.com'] });
    await expect(sendEmailCampaignTest(campaign.id, 'test@example.com')).rejects.toThrow('nu a acceptat');
  });

  it('updates recipients through the transactional RPC and propagates database errors', async () => {
    const params = {
      id: 'campaign-id',
      expectedUpdatedAt: '2026-12-24T12:00:00.123456Z',
      recipients: [{ email: 'new@example.com', name: null }],
    };
    const saved = [{ id: 'recipient-id', email: 'new@example.com', status: 'pending' }];
    mocks.rpc.mockResolvedValueOnce({ data: saved, error: null });
    await expect(updateEmailCampaignRecipients(params)).resolves.toEqual(saved);
    expect(mocks.rpc).toHaveBeenCalledWith('update_email_campaign_recipients', {
      p_campaign_id: params.id,
      p_expected_updated_at: params.expectedUpdatedAt,
      p_recipients: params.recipients,
      p_consent_confirmed: true,
    });
    expect(mocks.sendMail).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Un email este încă în curs de trimitere.' } });
    await expect(updateEmailCampaignRecipients(params)).rejects.toThrow('Un email este încă în curs');
  });
});
