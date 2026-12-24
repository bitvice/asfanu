'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import dynamic from 'next/dynamic';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { createEmailCampaignAction, fetchEmailCampaignsAction } from '@/features/email/campaign-actions';
import { ArrowRight, Loader2, Mail, Plus, RefreshCw, TreePine } from 'lucide-react';

const CampaignEditor = dynamic(() => import('@/components/email/CampaignEditor').then((module) => module.CampaignEditor), {
  ssr: false,
  loading: () => <p className="text-xs text-slate-500">Se încarcă editorul...</p>,
});

interface EmailCampaignListItem {
  id: string;
  name: string;
  subject: string;
  status: 'draft' | 'sending' | 'paused' | 'sent' | 'failed';
  created_at: string;
  sent_at: string | null;
  stats: { total: number; sent: number; failed: number; pending: number };
}

const statusLabels: Record<EmailCampaignListItem['status'], string> = {
  draft: 'Ciornă',
  sending: 'În curs',
  paused: 'Pe pauză',
  sent: 'Trimisă',
  failed: 'Cu erori',
};

const statusVariants: Record<EmailCampaignListItem['status'], 'secondary' | 'warning' | 'success' | 'destructive'> = {
  draft: 'secondary',
  sending: 'warning',
  paused: 'secondary',
  sent: 'success',
  failed: 'destructive',
};

export default function EmailCampaignsClient({ initialHtml, christmasTemplate }: {
  initialHtml: string;
  christmasTemplate: { name: string; subject: string; body: string };
}) {
  const router = useRouter();
  const [campaigns, setCampaigns] = React.useState<EmailCampaignListItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [body, setBody] = React.useState(initialHtml);
  const [recipientsText, setRecipientsText] = React.useState('');
  const [consentConfirmed, setConsentConfirmed] = React.useState(false);
  const [templateDialogOpen, setTemplateDialogOpen] = React.useState(false);
  const [editorRevision, setEditorRevision] = React.useState(0);

  const loadCampaigns = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCampaigns(await fetchEmailCampaignsAction());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Campaniile nu au putut fi încărcate.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  function applyChristmasTemplate() {
    setName(christmasTemplate.name);
    setSubject(christmasTemplate.subject);
    setBody(christmasTemplate.body);
    setEditorRevision((current) => current + 1);
    setTemplateDialogOpen(false);
  }

  async function createCampaign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const result = await createEmailCampaignAction({
        name,
        subject,
        body,
        bodyFormat: 'html',
        recipientsText,
        consentConfirmed,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.success) {
        router.push(`/email-campaigns/${result.campaignId}`);
      }
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Campania nu a putut fi creată.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Mail className="w-6 h-6 text-indigo-600" />
            Campanii de email
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Creați campanii, introduceți destinatari cu consimțământ și urmăriți rezultatul trimiterii.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadCampaigns} disabled={loading} className="gap-1.5 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reîmprospătează
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Plus className="w-4 h-4 text-indigo-600" /> Campanie nouă
          </CardTitle>
          <CardDescription className="text-xs">
            Editați vizual șablonul ASFANU sau lipiți un email HTML complet. Introduceți câte o adresă de email pe rând; mesajele se trimit individual, nu în CC/BCC.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createCampaign} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
              <div>
                <p className="text-xs font-medium text-emerald-950 dark:text-emerald-200">Crăciun 2026 · Mesaj pentru parteneri</p>
                <p className="mt-1 text-[11px] text-emerald-800 dark:text-emerald-300">Mesaj de mulțumire și bannerul de Crăciun ASFANU inclus în email.</p>
              </div>
              <Button type="button" variant="outline" size="sm" disabled={creating} onClick={() => setTemplateDialogOpen(true)} className="gap-1.5 text-xs">
                <TreePine className="h-4 w-4" /> Încarcă șablonul de Crăciun
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Numele campaniei
                <Input required minLength={3} maxLength={200} value={name} onChange={(event) => setName(event.target.value)} className="mt-1.5" />
              </label>
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Subiectul emailului
                <Input required maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} className="mt-1.5" />
              </label>
            </div>
            <CampaignEditor key={editorRevision} value={body} onChange={setBody} disabled={creating} />
            <div>
              <label htmlFor="campaign-recipients" className="text-xs font-medium text-slate-700 dark:text-slate-300 block mb-1.5">
                Lista destinatarilor
              </label>
              <Textarea
                id="campaign-recipients"
                required
                rows={6}
                maxLength={256 * 1024}
                value={recipientsText}
                onChange={(event) => setRecipientsText(event.target.value)}
                placeholder={'ana@exemplu.ro\nion@exemplu.ro'}
                aria-describedby="campaign-recipients-help"
                className="font-mono text-xs"
              />
              <p id="campaign-recipients-help" className="mt-1.5 text-[11px] text-slate-500">
                Câte o adresă de email pe rând, maximum 1.000 de destinatari. Rândurile goale sunt ignorate, iar duplicatele sunt eliminate automat.
              </p>
            </div>
            <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
              <input
                type="checkbox"
                required
                checked={consentConfirmed}
                onChange={(event) => setConsentConfirmed(event.target.checked)}
                className="mt-0.5 accent-indigo-600"
              />
              Confirm că persoanele din lista introdusă și-au dat consimțământul explicit pentru a primi aceste emailuri.
            </label>
            {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
            <Button type="submit" disabled={creating || !consentConfirmed} className="gap-2 bg-indigo-600 text-white hover:bg-indigo-700">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {creating ? 'Se salvează campania...' : 'Creează ciorna'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Încarcă șablonul de Crăciun</DialogTitle>
            <DialogDescription>
              Numele, subiectul și mesajul actual vor fi înlocuite cu șablonul pentru parteneri. Destinatarii și confirmarea consimțământului rămân neschimbate. Campania nu este salvată sau trimisă automat.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTemplateDialogOpen(false)}>Anulează</Button>
            <Button type="button" onClick={applyChristmasTemplate}>Folosește șablonul</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Campanii existente</h2>
        {loading ? (
          <div className="flex h-32 items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Se încarcă...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
            Nu există campanii de email încă.
          </div>
        ) : (
          <div className="space-y-2">
            {campaigns.map((campaign) => (
              <Link key={campaign.id} href={`/email-campaigns/${campaign.id}`} className="block">
                <Card className="transition-colors hover:border-indigo-300 dark:hover:border-indigo-700">
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{campaign.name}</h3>
                        <Badge variant={statusVariants[campaign.status]}>{statusLabels[campaign.status]}</Badge>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-500">{campaign.subject}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {campaign.stats.total} destinatari · {campaign.stats.sent} trimise · {campaign.stats.failed} eșuate · {campaign.stats.pending} rămase
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
