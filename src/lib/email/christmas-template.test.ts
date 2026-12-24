import { describe, expect, it } from 'vitest';
import { buildChristmasCampaignTemplate } from './christmas-template';
import { buildCampaignMessage } from './campaign-message';
import { MAX_CAMPAIGN_HTML_BYTES, MAX_CAMPAIGN_IMAGE_BYTES } from './campaign-content';

describe('Christmas partner campaign template', () => {
  it('keeps the approved partner message and sends only the supplied banner inline, without a separate header or tags', async () => {
    const template = await buildChristmasCampaignTemplate();
    const message = await buildCampaignMessage({ ...template, body_format: 'html' });
    expect(message.subject).toBe('Sărbători binecuvântate!');
    const paragraphs = [
      'Dragi parteneri,',
      'În prag de sărbători, vă mulțumim că ați ales să fiți alături de ASFANU și de comunitatea familiilor numeroase.',
      'Prin implicarea și generozitatea dumneavoastră, am reușit să aducem bucurie în viețile multor familii și să construim o comunitate în care solidaritatea și sprijinul reciproc se traduc în fapte.',
      'Ne bucurăm să avem alături oameni care cred, asemenea nouă, în valoarea familiei și în puterea binelui făcut împreună.',
      'Vă dorim un Crăciun binecuvântat, în care bucuria Nașterii Domnului nostru Iisus Hristos să vă aducă pace și împlinire alături de cei dragi, iar anul 2027 să ne ofere cât mai multe oportunități de a face lucruri bune împreună!',
      'Cu recunoștință,\nEchipa ASFANU – Asociația Familiilor Numeroase',
    ];
    for (const paragraph of paragraphs) expect(message.text).toContain(paragraph);
    expect(Buffer.byteLength(template.body, 'utf8')).toBeLessThanOrEqual(MAX_CAMPAIGN_HTML_BYTES);
    expect(message.attachments).toHaveLength(1);
    expect(message.attachments[0].contentType).toBe('image/jpeg');
    expect(message.html.match(/<img\b/g)).toHaveLength(1);
    expect(message.html).not.toContain('alt="Logo ASFANU"');
    expect(message.html).not.toContain('CRĂCIUN 2026');
    expect(message.html).not.toContain('FAMILIE. SOLIDARITATE. RECUNOȘTINȚĂ.');
    expect(message.html).not.toMatch(/<h[1-6]\b/);
    expect(message.html).not.toContain('✦');
    expect(message.html).not.toContain('&#10022;');
    expect(message.html).toMatch(/<a\b[^>]*href="https:\/\/www\.asfanu\.ro"[^>]*>www\.asfanu\.ro<\/a>/);
    for (const image of message.attachments) {
      expect(image.content.length).toBeLessThanOrEqual(MAX_CAMPAIGN_IMAGE_BYTES);
      expect(message.html).toContain(`src="cid:${image.cid}"`);
    }
    expect(message.html).not.toContain('src="data:');
    expect(message.html).not.toMatch(/<img[^>]+src="https?:/);
  });

  it('previews the same Christmas email with the inline banner visible in the browser', async () => {
    const template = await buildChristmasCampaignTemplate();
    const campaign = { ...template, body_format: 'html' as const };
    const sent = await buildCampaignMessage(campaign);
    const preview = await buildCampaignMessage(campaign, { preview: true });
    let expected = sent.html;
    for (const image of sent.attachments) {
      expected = expected.replaceAll(`cid:${image.cid}`, `data:${image.contentType};base64,${image.content.toString('base64')}`);
    }
    expect(preview.html).toBe(expected);
    expect(preview.text).toBe(sent.text);
  });
});
