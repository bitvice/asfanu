import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmailCampaignAction, sendEmailCampaignTestAction, startEmailCampaignAction, pauseEmailCampaignAction, updateEmailCampaignRecipientsAction } from './campaign-actions';
import { EmailCampaignConfigurationError } from '@/lib/email/dispatch-config';

const mocks = vi.hoisted(() => ({
  getCurrentUserProfile: vi.fn(),
  sendEmailCampaignTest: vi.fn(),
  startEmailCampaign: vi.fn(),
  pauseEmailCampaign: vi.fn(),
  createEmailCampaign: vi.fn(),
  updateEmailCampaignRecipients: vi.fn(),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/services/auth.service', () => ({
  getCurrentUserProfile: mocks.getCurrentUserProfile,
}));
vi.mock('@/services/email-campaign.service', () => ({
  sendEmailCampaignTest: mocks.sendEmailCampaignTest,
  startEmailCampaign: mocks.startEmailCampaign,
  pauseEmailCampaign: mocks.pauseEmailCampaign,
  createEmailCampaign: mocks.createEmailCampaign,
  updateEmailCampaignRecipients: mocks.updateEmailCampaignRecipients,
}));
vi.mock('@/lib/security/audit', () => ({
  logAuditEvent: mocks.logAuditEvent,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe('sendEmailCampaignTestAction', () => {
  const campaignId = 'c0d52830-1f24-4ed1-bebf-3ced5d023d64';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUserProfile.mockResolvedValue({ id: 'user-id', role: 'operator' });
    mocks.sendEmailCampaignTest.mockResolvedValue({ sentTo: 'test@example.com', messageId: 'message-id' });
    mocks.logAuditEvent.mockResolvedValue(true);
  });

  describe('updateEmailCampaignRecipientsAction', () => {
    const input = {
      id: 'c0d52830-1f24-4ed1-bebf-3ced5d023d64',
      expectedUpdatedAt: '2026-12-24T12:00:00.123456+00:00',
      recipientsText: ' ANA@example.com \nana@example.com\nion@example.com',
      consentConfirmed: true,
    };

    beforeEach(() => {
      vi.clearAllMocks();
      mocks.getCurrentUserProfile.mockResolvedValue({ id: 'user-id', role: 'operator' });
      mocks.updateEmailCampaignRecipients.mockResolvedValue([{ email: 'ana@example.com' }, { email: 'ion@example.com' }]);
      mocks.logAuditEvent.mockResolvedValue(true);
    });

    it.each([null, { id: 'user-id', role: 'viewer' }])('refuses unauthorized edits', async (profile) => {
      mocks.getCurrentUserProfile.mockResolvedValue(profile);
      await expect(updateEmailCampaignRecipientsAction(input)).rejects.toThrow('permisiunea');
      expect(mocks.updateEmailCampaignRecipients).not.toHaveBeenCalled();
    });

    it.each([
      { consentConfirmed: false },
      { id: 'invalid' },
      { expectedUpdatedAt: 'invalid' },
      { recipientsText: 'valid@example.com\ninvalid' },
      { recipientsText: ' \n ' },
    ])('rejects invalid input and missing consent before editing', async (invalid) => {
      expect(await updateEmailCampaignRecipientsAction({ ...input, ...invalid })).toHaveProperty('error');
      expect(mocks.updateEmailCampaignRecipients).not.toHaveBeenCalled();
    });

    it('normalizes and deduplicates addresses, keeps the exact version, and audits without starting the campaign', async () => {
      const result = await updateEmailCampaignRecipientsAction(input);
      expect(result.success).toBe(true);
      expect(mocks.updateEmailCampaignRecipients).toHaveBeenCalledWith({
        id: input.id,
        expectedUpdatedAt: input.expectedUpdatedAt,
        recipients: [{ email: 'ana@example.com', name: null }, { email: 'ion@example.com', name: null }],
      });
      expect(mocks.logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
        action: 'UPDATE_EMAIL_CAMPAIGN_RECIPIENTS', entityId: input.id, metadata: { recipient_count: 2 },
      }));
      expect(mocks.startEmailCampaign).not.toHaveBeenCalled();
      expect(mocks.sendEmailCampaignTest).not.toHaveBeenCalled();
    });

    it('returns database conflict errors explicitly without auditing a failed edit', async () => {
      mocks.updateEmailCampaignRecipients.mockRejectedValueOnce(new Error('Campania a fost modificată între timp.'));
      expect(await updateEmailCampaignRecipientsAction(input)).toEqual({ error: 'Campania a fost modificată între timp.' });
      expect(mocks.logAuditEvent).not.toHaveBeenCalled();
    });

    it('warns about audit failure after a successful save without suggesting the edit failed', async () => {
      mocks.logAuditEvent.mockResolvedValueOnce(false);
      const result = await updateEmailCampaignRecipientsAction(input);
      expect(result.success).toBe(true);
      expect(result.warning).toContain('Lista a fost salvată');
    });
  });

  it.each([null, { id: 'user-id', role: 'viewer' }])('refuses unauthorized users', async (profile) => {
    mocks.getCurrentUserProfile.mockResolvedValue(profile);

    await expect(sendEmailCampaignTestAction(campaignId, 'test@example.com')).rejects.toThrow('permisiunea');
    expect(mocks.sendEmailCampaignTest).not.toHaveBeenCalled();
  });

  it.each([
    [campaignId, 'not-an-email'],
    [campaignId, 'first@example.com,second@example.com'],
    ['not-an-id', 'test@example.com'],
  ])('rejects invalid campaign IDs and anything other than one email address', async (id, email) => {
    await expect(sendEmailCampaignTestAction(id, email)).rejects.toThrow('nu este validă');
    expect(mocks.sendEmailCampaignTest).not.toHaveBeenCalled();
  });

  it('normalizes the test address and audits test delivery separately', async () => {
    await expect(sendEmailCampaignTestAction(campaignId, ' test@example.com ')).resolves.toEqual({
      sentTo: 'test@example.com',
      messageId: 'message-id',
      warning: null,
    });

    expect(mocks.sendEmailCampaignTest).toHaveBeenCalledWith(campaignId, 'test@example.com');
    expect(mocks.logAuditEvent).toHaveBeenCalledWith({
      userId: 'user-id',
      action: 'TEST_EMAIL_CAMPAIGN',
      entityType: 'email_campaign',
      entityId: campaignId,
      metadata: { target_email: 'test@example.com', message_id: 'message-id' },
    });
  });

  it('warns about audit failure without suggesting a successful email needs resending', async () => {
    mocks.logAuditEvent.mockResolvedValue(false);

    const result = await sendEmailCampaignTestAction(campaignId, 'test@example.com');

    expect(result.sentTo).toBe('test@example.com');
    expect(result.warning).toContain('nu a putut fi salvat');
    expect(mocks.sendEmailCampaignTest).toHaveBeenCalledTimes(1);
  });

  it('starts only the selected campaign and does not send from the request', async () => {
    await startEmailCampaignAction(campaignId);
    expect(mocks.startEmailCampaign).toHaveBeenCalledWith(campaignId, false);
    expect(mocks.sendEmailCampaignTest).not.toHaveBeenCalled();
    expect(mocks.logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'START_EMAIL_CAMPAIGN', entityId: campaignId,
    }));
  });

  it.each([
    ['cron', 'CRON_SECRET'],
    ['supabaseUrl', 'NEXT_PUBLIC_SUPABASE_URL'],
    ['supabaseRole', 'SUPABASE_SERVICE_ROLE_KEY'],
    ['smtp', 'Parola SMTP'],
  ] as const)('returns a safe actionable error for missing %s configuration without recording a start', async (reason, expected) => {
    mocks.startEmailCampaign.mockRejectedValueOnce(new EmailCampaignConfigurationError(reason));
    await expect(startEmailCampaignAction(campaignId)).resolves.toEqual({ error: expect.stringContaining(expected), warning: null });
    expect(mocks.logAuditEvent).not.toHaveBeenCalled();
  });

  it('does not expose unexpected internal errors as configuration details', async () => {
    mocks.startEmailCampaign.mockRejectedValueOnce(new Error('internal database details'));
    await expect(startEmailCampaignAction(campaignId)).rejects.toThrow('internal database details');
    expect(mocks.logAuditEvent).not.toHaveBeenCalled();
  });

  it('persists pause through the authenticated control service', async () => {
    await pauseEmailCampaignAction(campaignId);
    expect(mocks.pauseEmailCampaign).toHaveBeenCalledWith(campaignId);
  });

  it('does not allow viewers to start or pause campaigns', async () => {
    mocks.getCurrentUserProfile.mockResolvedValue({ id: 'user-id', role: 'viewer' });
    await expect(startEmailCampaignAction(campaignId)).rejects.toThrow('permisiunea');
    await expect(pauseEmailCampaignAction(campaignId)).rejects.toThrow('permisiunea');
    expect(mocks.startEmailCampaign).not.toHaveBeenCalled();
    expect(mocks.pauseEmailCampaign).not.toHaveBeenCalled();
  });

  it('creates a draft from textarea recipients without sending any email', async () => {
    mocks.createEmailCampaign.mockResolvedValueOnce({ id: campaignId, recipientCount: 2 });
    await expect(createEmailCampaignAction({
      name: 'Campanie test',
      subject: 'Subiect',
      body: 'Mesaj',
      recipientsText: ' ANA@example.com \n\nion@example.com\nana@example.com',
      consentConfirmed: true,
    })).resolves.toEqual({ success: true, campaignId });

    expect(mocks.createEmailCampaign).toHaveBeenCalledWith({
      name: 'Campanie test',
      subject: 'Subiect',
      body: 'Mesaj',
      bodyFormat: 'text',
      recipients: [
        { email: 'ana@example.com', name: null },
        { email: 'ion@example.com', name: null },
      ],
    });
    expect(mocks.startEmailCampaign).not.toHaveBeenCalled();
    expect(mocks.sendEmailCampaignTest).not.toHaveBeenCalled();
  });

  it('rejects invalid recipient lines before creating a draft', async () => {
    await expect(createEmailCampaignAction({
      name: 'Campanie test',
      subject: 'Subiect',
      body: 'Mesaj',
      recipientsText: 'ana@example.com\ninvalid',
      consentConfirmed: true,
    })).resolves.toEqual({ error: expect.stringContaining('rândul 2') });
    expect(mocks.createEmailCampaign).not.toHaveBeenCalled();
  });

  it('still requires consent for the textarea recipient list', async () => {
    const result = await createEmailCampaignAction({
      name: 'Campanie test',
      subject: 'Subiect',
      body: 'Mesaj',
      recipientsText: 'ana@example.com',
      consentConfirmed: false,
    });
    expect(result).toHaveProperty('error');
    expect(mocks.createEmailCampaign).not.toHaveBeenCalled();
  });

  it('saves sanitized HTML as HTML, without starting delivery', async () => {
    mocks.createEmailCampaign.mockResolvedValueOnce({ id: campaignId, recipientCount: 1 });
    await createEmailCampaignAction({
      name: 'Campanie HTML',
      subject: 'Subiect',
      body: '<html><body><p onclick="alert(1)">Mesaj</p><script>alert(1)</script></body></html>',
      bodyFormat: 'html',
      recipientsText: 'ana@example.com',
      consentConfirmed: true,
    });
    expect(mocks.createEmailCampaign).toHaveBeenCalledWith(expect.objectContaining({
      bodyFormat: 'html',
      body: '<html><body><p>Mesaj</p></body></html>',
    }));
    expect(mocks.startEmailCampaign).not.toHaveBeenCalled();
  });
});
