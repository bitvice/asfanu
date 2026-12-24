// @vitest-environment jsdom

import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import EmailCampaignsClient from './email-campaigns-client';

const actions = vi.hoisted(() => ({
  createEmailCampaignAction: vi.fn(),
  fetchEmailCampaignsAction: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/features/email/campaign-actions', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/dynamic', () => ({
  default: () => function Editor({ value }: { value: string }) {
    const [initialHtml] = useState(value);
    return createElement('textarea', { 'aria-label': 'Editor email', value: initialHtml, readOnly: true });
  },
}));

describe('Christmas template loading', () => {
  it('only replaces content after confirmation, remounts the editor, and keeps recipients and consent without saving', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const template = { name: 'Crăciun parteneri', subject: 'Sărbători binecuvântate!', body: '<p>Mesaj de Crăciun</p>' };
    const clickButton = async (label: string) => {
      const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.trim() === label);
      expect(button).toBeDefined();
      await act(async () => { button!.click(); });
    };

    try {
      await act(async () => {
        root.render(createElement(EmailCampaignsClient, { initialHtml: '<p>Mesaj inițial</p>', christmasTemplate: template }));
      });
      const [name, subject] = Array.from(container.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])'));
      const recipients = container.querySelector<HTMLTextAreaElement>('#campaign-recipients')!;
      const consent = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      await act(async () => {
        for (const [input, value] of [[name, 'Ciornă proprie'], [subject, 'Subiect propriu']] as const) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(recipients, 'partener@example.com');
        recipients.dispatchEvent(new Event('input', { bubbles: true }));
        consent.click();
      });
      await clickButton('Încarcă șablonul de Crăciun');
      expect(name.value).toBe('Ciornă proprie');
      await clickButton('Anulează');
      expect(subject.value).toBe('Subiect propriu');
      expect(container.querySelector<HTMLTextAreaElement>('[aria-label="Editor email"]')!.value).toBe('<p>Mesaj inițial</p>');

      await clickButton('Încarcă șablonul de Crăciun');
      await clickButton('Folosește șablonul');
      expect(name.value).toBe(template.name);
      expect(subject.value).toBe(template.subject);
      expect(container.querySelector<HTMLTextAreaElement>('[aria-label="Editor email"]')!.value).toBe(template.body);
      expect(recipients.value).toBe('partener@example.com');
      expect(consent.checked).toBe(true);
      expect(actions.createEmailCampaignAction).not.toHaveBeenCalled();
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
