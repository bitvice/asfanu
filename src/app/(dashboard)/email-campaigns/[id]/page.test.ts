// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EmailCampaignDetailPage from './page';
import type { Database } from '@/types/database.types';

type Recipient = Database['public']['Tables']['email_campaign_recipients']['Row'];
const mocks = vi.hoisted(() => ({
  fetchEmailCampaignAction: vi.fn(),
  updateEmailCampaignRecipientsAction: vi.fn(),
  startEmailCampaignAction: vi.fn(),
  pauseEmailCampaignAction: vi.fn(),
  sendEmailCampaignTestAction: vi.fn(),
}));
vi.mock('@/features/email/campaign-actions', () => mocks);
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'campaign-id' }) }));

const recipient = (email: string, status: Recipient['status']): Recipient => ({
  id: email, campaign_id: 'campaign-id', email, name: null, status,
  error: status === 'failed' ? 'SMTP failed' : null,
  smtp_message_id: null, sent_at: null, updated_at: '2026-12-24T12:00:00Z',
});
const originalRecipients = [
  recipient('pending@example.com', 'pending'),
  recipient('sent@example.com', 'sent'),
  recipient('failed@example.com', 'failed'),
];
const campaign = {
  id: 'campaign-id', name: 'Campanie test', subject: 'Subiect', body: 'Mesaj', body_format: 'html',
  status: 'paused', recipients: originalRecipients, previewHtml: '<p>Mesaj</p>', previewFrom: 'ASFANU',
  created_at: '2026-12-24T12:00:00Z', updated_at: '2026-12-24T12:00:00.123456+00:00', sent_at: null,
};

describe('campaign recipient editing', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    mocks.fetchEmailCampaignAction.mockResolvedValue(campaign);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  const click = async (label: string) => {
    const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.trim() === label);
    expect(button).toBeDefined();
    await act(async () => { button!.click(); });
  };
  const open = async () => {
    await act(async () => { root.render(createElement(EmailCampaignDetailPage)); });
    await click('Modifică destinatarii');
    return document.querySelector<HTMLTextAreaElement>('#edit-campaign-recipients')!;
  };
  const fill = async (textarea: HTMLTextAreaElement) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'new@example.com');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    });
  };

  it.each(['draft', 'paused'])('saves editable addresses for %s campaigns while retaining history and not starting delivery', async (status) => {
    mocks.fetchEmailCampaignAction.mockResolvedValue({ ...campaign, status });
    mocks.updateEmailCampaignRecipientsAction.mockResolvedValue({
      success: true,
      recipients: [...originalRecipients.slice(1), recipient('new@example.com', 'pending')],
      warning: null,
    });
    const textarea = await open();
    expect(textarea.value).toBe('pending@example.com');
    expect(document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    await fill(textarea);
    await click('Salvează destinatarii');
    expect(mocks.updateEmailCampaignRecipientsAction).toHaveBeenCalledWith({
      id: 'campaign-id',
      expectedUpdatedAt: campaign.updated_at,
      recipientsText: 'new@example.com',
      consentConfirmed: true,
    });
    expect(document.body.textContent).toContain('new@example.com');
    expect(document.body.textContent).toContain('sent@example.com');
    expect(document.body.textContent).toContain('failed@example.com');
    expect(document.body.textContent).not.toContain('pending@example.com');
    expect(mocks.startEmailCampaignAction).not.toHaveBeenCalled();
  });

  it('keeps unsaved addresses visible when the database rejects a stale edit', async () => {
    mocks.updateEmailCampaignRecipientsAction.mockResolvedValue({ error: 'Campania a fost modificată între timp.' });
    const textarea = await open();
    await fill(textarea);
    await click('Salvează destinatarii');
    expect(textarea.isConnected).toBe(true);
    expect(textarea.value).toBe('new@example.com');
    expect(document.body.textContent).toContain('Campania a fost modificată între timp.');
    expect(mocks.startEmailCampaignAction).not.toHaveBeenCalled();
  });

  it('blocks editing while a paused campaign still has a reserved delivery', async () => {
    mocks.fetchEmailCampaignAction.mockResolvedValue({
      ...campaign, recipients: [recipient('inflight@example.com', 'sending')],
    });

    await act(async () => { root.render(createElement(EmailCampaignDetailPage)); });
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes('Modifică destinatarii'));
    expect(button?.disabled).toBe(true);
    expect(container.textContent).toContain('după finalizarea emailului deja rezervat');
    expect(mocks.updateEmailCampaignRecipientsAction).not.toHaveBeenCalled();
  });

  it('shows a configuration error without displaying the campaign as started', async () => {
    mocks.fetchEmailCampaignAction.mockResolvedValue({ ...campaign, status: 'draft' });
    mocks.startEmailCampaignAction.mockResolvedValue({ error: 'Configurați CRON_SECRET pentru motorul de campanii.' });
    await act(async () => { root.render(createElement(EmailCampaignDetailPage)); });
    await click('Pornește campania');
    await click('Confirmă pornirea');
    expect(container.textContent).toContain('Configurați CRON_SECRET pentru motorul de campanii.');
    expect(container.textContent).toContain('Ciornă');
    expect(container.textContent).not.toContain('Campania rulează pe server');
    expect(mocks.fetchEmailCampaignAction).toHaveBeenCalledTimes(1);
  });
});
