import { describe, expect, it } from 'vitest';
import { sanitizeCampaignHtml } from './campaign-html';
import { MAX_CAMPAIGN_HTML_BYTES, MAX_CAMPAIGN_IMAGE_BYTES } from './campaign-content';

describe('campaign HTML validation', () => {
  it('keeps email tables and styling while removing active content and event handlers', () => {
    const html = sanitizeCampaignHtml('<html><head><style>td{color:red}</style></head><body><table width="600"><tr><td style="padding:20px" onclick="alert(1)">Mesaj</td></tr></table><script>alert(1)</script><iframe src="https://example.com"></iframe><a href="javascript:alert(1)">Link</a></body></html>');
    expect(html).toContain('<style>td{color:red}</style>');
    expect(html).toContain('<table width="600">');
    expect(html).toContain('style="padding:20px"');
    expect(html).not.toMatch(/<script|<iframe|onclick|javascript:/i);
  });

  it('rejects empty HTML, unsupported images and missing CID attachments', () => {
    expect(() => sanitizeCampaignHtml('<p><br></p>')).toThrow('gol');
    expect(() => sanitizeCampaignHtml('<img src="data:image/svg+xml;base64,PHN2Zy8+">')).toThrow('PNG, JPEG');
    expect(() => sanitizeCampaignHtml('<img src="cid:missing-image">')).toThrow('fișierul original');
    expect(() => sanitizeCampaignHtml('<img src="/local-image.png">')).toThrow('sursă validă');
    expect(() => sanitizeCampaignHtml('<img src="data:image/png;base64,dGVzdA==">')).toThrow('formatului declarat');
  });

  it('enforces image and document byte limits on pasted source as well as uploads', () => {
    const tooLargeImage = Buffer.alloc(MAX_CAMPAIGN_IMAGE_BYTES + 1);
    expect(() => sanitizeCampaignHtml(`<img src="data:image/png;base64,${tooLargeImage.toString('base64')}">`)).toThrow('512 KB');
    expect(() => sanitizeCampaignHtml(`<p>${'ă'.repeat(MAX_CAMPAIGN_HTML_BYTES / 2)}</p>`)).toThrow('1,5 MB');
    expect(() => sanitizeCampaignHtml(`<p>${'&'.repeat(310_000)}</p>`)).toThrow('1,5 MB');
  });
});
