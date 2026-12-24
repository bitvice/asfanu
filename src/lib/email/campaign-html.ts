import sanitizeHtml from 'sanitize-html';
import { convert } from 'html-to-text';
import { CAMPAIGN_LOGO_CID, MAX_CAMPAIGN_HTML_BYTES, MAX_CAMPAIGN_IMAGE_BYTES } from './campaign-content';

export interface CampaignInlineAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  contentDisposition: 'inline';
  cid: string;
}

function decodeImage(src: string) {
  const match = /^data:(image\/(png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(src);
  if (!match) {
    throw new Error('Imaginile încorporate trebuie să fie PNG, JPEG, GIF sau WebP în format base64.');
  }
  const content = Buffer.from(match[3], 'base64');
  if (content.toString('base64') !== match[3] || content.length > MAX_CAMPAIGN_IMAGE_BYTES) {
    throw new Error('O imagine este invalidă sau depășește limita de 512 KB.');
  }
  const type = match[2].toLowerCase();
  const valid = type === 'png' ? content.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    : type === 'jpeg' ? content.subarray(0, 3).toString('hex') === 'ffd8ff'
    : type === 'gif' ? /^GIF8[79]a$/.test(content.subarray(0, 6).toString())
    : content.subarray(0, 4).toString() === 'RIFF' && content.subarray(8, 12).toString() === 'WEBP';
  if (!valid) throw new Error('Conținutul unei imagini nu corespunde formatului declarat.');
  return { content, contentType: match[1].toLowerCase(), extension: type === 'jpeg' ? 'jpg' : type };
}

function assertHtmlSize(html: string) {
  if (Buffer.byteLength(html, 'utf8') > MAX_CAMPAIGN_HTML_BYTES) {
    throw new Error('Emailul HTML, inclusiv imaginile, poate avea maximum 1,5 MB.');
  }
}

export function sanitizeCampaignHtml(html: string, transformImage?: (src: string) => string) {
  assertHtmlSize(html);
  const clean = sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'html', 'head', 'body', 'title', 'meta', 'style', 'img', 'center', 'font'],
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      '*': ['style', 'class', 'id', 'dir', 'lang', 'role', 'aria-label', 'align', 'valign', 'bgcolor', 'width', 'height', 'border', 'cellspacing', 'cellpadding', 'colspan', 'rowspan'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      meta: ['charset', 'name', 'content'],
      font: ['color', 'face', 'size'],
      style: ['media', 'type'],
    },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['https', 'http', 'data', 'cid'] },
    allowProtocolRelative: false,
    // Email CSS is isolated in sandboxed iframes, never injected into the app DOM.
    allowVulnerableTags: true,
    transformTags: {
      img: (tagName, attribs) => {
        const src = attribs.src || '';
        if (/^data:/i.test(src)) {
          decodeImage(src);
        } else if (src !== `cid:${CAMPAIGN_LOGO_CID}` && !/^https?:\/\/[^\s]+$/i.test(src)) {
          throw new Error('O imagine nu are o sursă validă. Încărcați-o din editor; referințele CID externe nu pot fi copiate fără fișierul original.');
        }
        return { tagName, attribs: { ...attribs, src: transformImage ? transformImage(src) : src } };
      },
    },
  });
  if (!convert(clean, { wordwrap: false, selectors: [{ selector: 'img', format: 'skip' }] }).trim() && !/<img\b/i.test(clean)) {
    throw new Error('Conținutul emailului nu poate fi gol.');
  }
  const document = /^\s*<!doctype html(?:\s[^>]*)?>/i.test(html) ? `<!DOCTYPE html>\n${clean}` : clean;
  assertHtmlSize(document);
  return document;
}

export function buildCampaignHtml(body: string, logo: Buffer, preview: boolean) {
  const images = new Map<string, CampaignInlineAttachment>();
  const html = sanitizeCampaignHtml(body, (src) => {
    if (/^https?:/i.test(src)) return src;
    const image = src === `cid:${CAMPAIGN_LOGO_CID}`
      ? { content: logo, contentType: 'image/png', extension: 'png' }
      : decodeImage(src);
    const isLogo = image.content.equals(logo);
    const key = isLogo ? CAMPAIGN_LOGO_CID : src;
    let attachment = images.get(key);
    if (!attachment) {
      const index = images.size + 1;
      attachment = {
        ...image,
        filename: isLogo ? 'asfanu-logo.png' : `imagine-${index}.${image.extension}`,
        contentDisposition: 'inline',
        cid: isLogo ? CAMPAIGN_LOGO_CID : `campaign-image-${index}@asfanu.ro`,
      };
      images.set(key, attachment);
    }
    return preview ? `data:${attachment.contentType};base64,${attachment.content.toString('base64')}` : `cid:${attachment.cid}`;
  });
  return {
    html,
    text: convert(html, {
      wordwrap: false,
      selectors: [
        { selector: 'head', format: 'skip' },
        { selector: 'img', format: 'skip' },
      ],
    }),
    attachments: Array.from(images.values()),
  };
}
