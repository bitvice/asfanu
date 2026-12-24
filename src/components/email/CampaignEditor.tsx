'use client';

import * as React from 'react';
import SunEditor, { type SunEditorInstance } from '@suneditor/suneditor-react';
import ro from 'suneditor/langs/ro';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Code, Eye } from 'lucide-react';
import { MAX_CAMPAIGN_IMAGE_BYTES, MAX_CAMPAIGN_HTML_BYTES } from '@/lib/email/campaign-content';
import 'suneditor/css/editor';
import 'suneditor/css/contents';

interface CampaignEditorProps {
  value: string;
  onChange: (html: string) => void;
  disabled?: boolean;
}

function VisualEditor({ value, onChange, disabled }: CampaignEditorProps) {
  const editor = React.useRef<SunEditorInstance | null>(null);
  const container = React.useRef<HTMLDivElement>(null);
  const [initialHtml] = React.useState(value);

  return (
    <div ref={container}>
      <SunEditor
        ref={editor}
        disabled={disabled}
        onChange={() => {
          const html = editor.current?.$.html.get({ includeFullPage: true });
          if (typeof html === 'string') onChange(html);
        }}
        options={(se) => ({
          lang: ro,
          plugins: [se.plugins.link, se.plugins.image, se.plugins.table, se.plugins.fontColor, se.plugins.align, se.plugins.list, se.plugins.fontSize],
          buttonList: [
            ['undo', 'redo'],
            ['bold', 'italic', 'underline', 'fontSize', 'fontColor'],
            ['align', 'list'],
            ['link', 'table', 'image'],
          ],
          height: '520px',
          iframe: true,
          iframe_fullPage: true,
          iframe_attributes: { sandbox: 'allow-same-origin', title: 'Editor vizual email' },
          iframe_cssFileName: [],
          events: {
            onload: ({ $ }) => {
              const document = new DOMParser().parseFromString(initialHtml, 'text/html');
              $.html.setFullPage({ head: document.head.innerHTML, body: document.body.innerHTML });
              const frameDocument = container.current?.querySelector('iframe')?.contentDocument;
              // The editor filters style blocks; retain email CSS inside its sandbox.
              for (const style of Array.from(document.querySelectorAll('style'))) {
                frameDocument?.head.appendChild(style.cloneNode(true));
              }
              const body = frameDocument?.body;
              if (body) {
                for (const attribute of ['style', 'bgcolor', 'dir', 'lang']) {
                  const value = document.body.getAttribute(attribute);
                  if (value !== null) body.setAttribute(attribute, value);
                }
                for (const className of Array.from(document.body.classList)) body.classList.add(className);
              }
              $.history.reset();
            },
          },
          strictMode: {
            tagFilter: true,
            formatFilter: false,
            classFilter: false,
            textStyleTagFilter: false,
            attrFilter: false,
            styleFilter: false,
          },
          image: {
            createFileInput: true,
            createUrlInput: false,
            uploadSingleSizeLimit: MAX_CAMPAIGN_IMAGE_BYTES,
            uploadSizeLimit: MAX_CAMPAIGN_HTML_BYTES,
            acceptedFormats: 'image/png,image/jpeg,image/gif,image/webp',
            defaultWidth: '100%',
          },
        })}
      />
    </div>
  );
}

export function CampaignEditor(props: CampaignEditorProps) {
  const [sourceMode, setSourceMode] = React.useState(false);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Conținutul emailului</span>
        <Button type="button" variant="outline" size="sm" disabled={props.disabled} onClick={() => setSourceMode((current) => !current)} className="gap-1.5 text-xs">
          {sourceMode ? <Eye className="h-3.5 w-3.5" /> : <Code className="h-3.5 w-3.5" />}
          {sourceMode ? 'Editor vizual' : 'Sursă HTML'}
        </Button>
      </div>
      {sourceMode ? (
        <Textarea
          aria-label="Sursa HTML a emailului"
          rows={22}
          maxLength={MAX_CAMPAIGN_HTML_BYTES}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          disabled={props.disabled}
          spellCheck={false}
          className="font-mono text-xs"
        />
      ) : <VisualEditor {...props} />}
      <p className="text-[11px] text-slate-500">
        „Sursă HTML” înlocuiește întregul email. Folosiți butonul imagine din bara editorului pentru a încărca imagini inline (PNG, JPEG, GIF, WebP; maximum 512 KB fiecare, email HTML de maximum 1,5 MB).
        Codul activ și atributele nesigure sunt eliminate la salvare. Imaginile din URL-uri HTML externe rămân externe.
      </p>
    </div>
  );
}
