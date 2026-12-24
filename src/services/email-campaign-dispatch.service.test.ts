import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchNextEmailCampaignMessage } from './email-campaign-dispatch.service';
import { buildCampaignMessage } from '@/lib/email/campaign-message';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), sendMail: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock('@/lib/email/smtp-transport', () => ({
  getSmtpConfig: () => ({ from: 'sender@example.com', pass: 'test-password' }),
  createSmtpTransport: () => ({ sendMail: mocks.sendMail }),
}));

describe('persistent email dispatcher', () => {
  const delivery = {
    recipientId: '4c4a0adb-8f63-43e3-bb41-527e390d2a35',
    campaignId: '5c4a0adb-8f63-43e3-bb41-527e390d2a35',
    claimToken: '6c4a0adb-8f63-43e3-bb41-527e390d2a35',
    email: 'recipient@example.com',
    subject: 'Campanie',
    body: 'Mesajul campaniei',
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('CRON_SECRET', 'test-secret-with-more-than-16-characters');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://test.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role');
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    mocks.sendMail.mockResolvedValue({ accepted: [delivery.email], rejected: [], messageId: 'smtp-id' });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('does not send when the database denies a reservation (cooldown or concurrent worker)', async () => {
    expect(await dispatchNextEmailCampaignMessage()).toEqual({ status: 'idle' });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('sends exactly one reserved message and commits the SMTP result', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: delivery, error: null });

    expect(await dispatchNextEmailCampaignMessage()).toEqual({
      status: 'sent', campaignId: delivery.campaignId, recipientId: delivery.recipientId,
    });
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).toHaveBeenCalledWith({
      from: 'sender@example.com', to: delivery.email, ...await buildCampaignMessage(delivery),
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith('finish_email_campaign_delivery', {
      p_claim_token: delivery.claimToken, p_error: null, p_message_id: 'smtp-id',
    });
  });

  it('persists SMTP failures without retrying within the invocation', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: delivery, error: null });
    mocks.sendMail.mockRejectedValueOnce(new Error('SMTP timeout'));

    expect((await dispatchNextEmailCampaignMessage()).status).toBe('failed');
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenLastCalledWith('finish_email_campaign_delivery', {
      p_claim_token: delivery.claimToken, p_error: 'SMTP timeout', p_message_id: null,
    });

  });

  it('preserves the full HTML format returned by the reservation RPC', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: { ...delivery, body: '<html><body><p>HTML personalizat</p></body></html>', bodyFormat: 'html' },
      error: null,
    });
    await dispatchNextEmailCampaignMessage();
    expect(mocks.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      html: '<html><body><p>HTML personalizat</p></body></html>',
      text: 'HTML personalizat',
      attachments: [],
    }));
  });

  it('records a rejected recipient as a failure rather than a successful send', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: delivery, error: null });
    mocks.sendMail.mockResolvedValueOnce({ accepted: [], rejected: [delivery.email], messageId: 'smtp-id' });

    expect((await dispatchNextEmailCampaignMessage()).status).toBe('failed');
    expect(mocks.rpc).toHaveBeenLastCalledWith('finish_email_campaign_delivery', {
      p_claim_token: delivery.claimToken,
      p_error: 'Serverul SMTP nu a acceptat destinatarul.',
      p_message_id: null,
    });
  });

  it('does not mark an SMTP-accepted message as failed when result persistence fails', async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: delivery, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'DB unavailable' } });

    await expect(dispatchNextEmailCampaignMessage()).rejects.toThrow('Verificați trimiterea');
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenLastCalledWith('finish_email_campaign_delivery', {
      p_claim_token: delivery.claimToken, p_error: null, p_message_id: 'smtp-id',
    });
  });

  it('fails before claiming if the privileged worker credentials are missing', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    await expect(dispatchNextEmailCampaignMessage()).rejects.toThrow('SUPABASE_SERVICE_ROLE_KEY');
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('identifies a missing Supabase URL before claiming', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    await expect(dispatchNextEmailCampaignMessage()).rejects.toThrow('NEXT_PUBLIC_SUPABASE_URL');
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('surfaces reservation failures without sending an email', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'DB unavailable' } });
    await expect(dispatchNextEmailCampaignMessage()).rejects.toThrow('rezerva emailul');
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});
