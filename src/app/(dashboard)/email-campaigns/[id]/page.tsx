'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fetchEmailCampaignAction, startEmailCampaignAction, pauseEmailCampaignAction, sendEmailCampaignTestAction, updateEmailCampaignRecipientsAction } from '@/features/email/campaign-actions';
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2, Mail, Pencil, RefreshCw, Send, Square } from 'lucide-react';
import type { Database } from '@/types/database.types';

type EmailCampaign = Database['public']['Tables']['email_campaigns']['Row'];
type EmailRecipient = Database['public']['Tables']['email_campaign_recipients']['Row'];

interface CampaignDetail extends EmailCampaign {
  recipients: EmailRecipient[];
  previewHtml: string;
  previewFrom: string;
}

type CampaignStatus = EmailCampaign['status'];
const campaignStatusLabels: Record<CampaignStatus, string> = {
  draft: 'Ciornă',
  sending: 'În curs de trimitere',
  paused: 'Pe pauză',
  sent: 'Trimisă',
  failed: 'Cu erori',
};
const recipientStatusLabels: Record<EmailRecipient['status'], string> = {
  pending: 'În așteptare',
  sending: 'Se trimite',
  sent: 'Trimis',
  failed: 'Eșuat',
};

export default function EmailCampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [campaign, setCampaign] = React.useState<CampaignDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [working, setWorking] = React.useState(false);
  const [confirmMode, setConfirmMode] = React.useState<'send' | 'retry' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [refreshError, setRefreshError] = React.useState<string | null>(null);
  const [testEmail, setTestEmail] = React.useState('');
  const [testing, setTesting] = React.useState(false);
  const [testError, setTestError] = React.useState<string | null>(null);
  const [testSuccess, setTestSuccess] = React.useState<string | null>(null);
  const [testWarning, setTestWarning] = React.useState<string | null>(null);
  const [recipientsOpen, setRecipientsOpen] = React.useState(false);
  const [recipientsText, setRecipientsText] = React.useState('');
  const [recipientsVersion, setRecipientsVersion] = React.useState('');
  const [recipientConsent, setRecipientConsent] = React.useState(false);
  const [recipientsError, setRecipientsError] = React.useState<string | null>(null);
  const [recipientsSuccess, setRecipientsSuccess] = React.useState<string | null>(null);

  const loadCampaign = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCampaign(await fetchEmailCampaignAction(id));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Campania nu a putut fi încărcată.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    loadCampaign();
  }, [loadCampaign]);

  const shouldRefresh = campaign?.status === 'sending'
    || campaign?.recipients.some((recipient) => recipient.status === 'sending');

  React.useEffect(() => {
    if (!shouldRefresh) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const updated = await fetchEmailCampaignAction(id);
        if (!cancelled) {
          setCampaign(updated);
          setRefreshError(null);
        }
      } catch (refreshError) {
        if (!cancelled) {
          setRefreshError(refreshError instanceof Error ? refreshError.message : 'Progresul nu a putut fi actualizat.');
        }
      }
      if (!cancelled) timer = setTimeout(refresh, 15000);
    }
    timer = setTimeout(refresh, 15000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [id, shouldRefresh]);

  async function processCampaign(retryFailed: boolean) {
    setConfirmMode(null);
    setWorking(true);
    setError(null);
    setWarning(null);
    try {
      const result = await startEmailCampaignAction(id, retryFailed);
      if (result.error) {
        setError(result.error);
        return;
      }
      setWarning(result.warning);
      setCampaign((current) => current ? { ...current, status: 'sending' } : current);
      setCampaign(await fetchEmailCampaignAction(id));
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Trimiterea campaniei a eșuat.');
    } finally {
      setWorking(false);
    }
  }

  async function pauseCampaign() {
    setWorking(true);
    setError(null);
    setWarning(null);
    try {
      const result = await pauseEmailCampaignAction(id);
      setWarning(result.warning);
      setCampaign((current) => current ? { ...current, status: 'paused' } : current);
      setCampaign(await fetchEmailCampaignAction(id));
    } catch (pauseError) {
      setError(pauseError instanceof Error ? pauseError.message : 'Campania nu a putut fi pusă pe pauză.');
    } finally {
      setWorking(false);
    }
  }

  async function sendTest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTesting(true);
    setTestError(null);
    setTestSuccess(null);
    setTestWarning(null);
    try {
      const result = await sendEmailCampaignTestAction(id, testEmail);
      setTestSuccess(`Emailul de test a fost acceptat de serverul SMTP pentru ${result.sentTo}. Verificați și folderul Spam.`);
      setTestWarning(result.warning);
    } catch (sendError) {
      setTestError(sendError instanceof Error ? sendError.message : 'Emailul de test nu a putut fi trimis.');
    } finally {
      setTesting(false);
    }
  }

  async function editRecipients() {
    setWorking(true);
    setError(null);
    setRecipientsSuccess(null);
    try {
      const current: CampaignDetail = await fetchEmailCampaignAction(id);
      setCampaign(current);
      if (current.status !== 'draft' && current.status !== 'paused') {
        throw new Error('Lista poate fi modificată doar în Ciornă sau Pe pauză.');
      }
      if (current.recipients.some((recipient) => recipient.status === 'sending')) {
        throw new Error('Un email este încă în curs de trimitere. Așteptați finalizarea și reîncercați.');
      }
      setRecipientsText(current.recipients.filter((recipient) => recipient.status === 'pending').map((recipient) => recipient.email).join('\n'));
      setRecipientsVersion(current.updated_at);
      setRecipientConsent(false);
      setRecipientsError(null);
      setRecipientsOpen(true);
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : 'Lista destinatarilor nu a putut fi încărcată.');
    } finally {
      setWorking(false);
    }
  }

  async function saveRecipients(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setRecipientsError(null);
    try {
      const result = await updateEmailCampaignRecipientsAction({
        id,
        expectedUpdatedAt: recipientsVersion,
        recipientsText,
        consentConfirmed: recipientConsent,
      });
      if (result.error) {
        setRecipientsError(result.error);
        return;
      }
      if (result.success) {
        setCampaign((current) => current ? { ...current, recipients: result.recipients } : current);
        setWarning(result.warning);
        setRecipientsSuccess('Lista destinatarilor a fost salvată. Campania nu a fost pornită.');
        setRecipientsOpen(false);
      }
    } catch (saveError) {
      setRecipientsError(saveError instanceof Error ? saveError.message : 'Lista destinatarilor nu a putut fi salvată.');
    } finally {
      setWorking(false);
    }
  }

  if (loading) {
    return <div className="flex h-48 items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Se încarcă campania...</div>;
  }

  if (!campaign) {
    return (
      <div className="space-y-4">
        <Link href="/email-campaigns" className="inline-flex items-center gap-2 text-sm text-indigo-600"><ArrowLeft className="h-4 w-4" /> Înapoi la campanii</Link>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  const sentCount = campaign.recipients.filter((recipient) => recipient.status === 'sent').length;
  const failedCount = campaign.recipients.filter((recipient) => recipient.status === 'failed').length;
  const pendingCount = campaign.recipients.filter((recipient) => recipient.status === 'pending' || recipient.status === 'sending').length;
  const canSend = campaign.status === 'draft' || campaign.status === 'paused';
  const canRetry = campaign.status === 'failed' && failedCount > 0;
  const hasInFlightRecipient = campaign.recipients.some((recipient) => recipient.status === 'sending');

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/email-campaigns" className="mb-2 inline-flex items-center gap-1.5 text-xs text-indigo-600 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Toate campaniile
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            <Mail className="h-6 w-6 text-indigo-600" /> {campaign.name}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {campaign.status === 'sending' ? (
            <Button disabled={working || testing} variant="outline" onClick={pauseCampaign} className="gap-2">
              {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />} Pune pe pauză
            </Button>
          ) : canSend ? (
            <Button disabled={working || testing} onClick={() => setConfirmMode('send')} className="gap-2 bg-indigo-600 text-white hover:bg-indigo-700">
              {campaign.status === 'paused' ? <RefreshCw className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              {campaign.status === 'paused' ? 'Reia campania' : 'Pornește campania'}
            </Button>
          ) : canRetry ? (
            <Button disabled={working || testing} onClick={() => setConfirmMode('retry')} className="gap-2 bg-amber-600 text-white hover:bg-amber-700">
              <RefreshCw className="h-4 w-4" /> Reîncearcă emailurile eșuate
            </Button>
          ) : null}
        </div>
      </div>

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      {warning && <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{warning}</p>}
      {refreshError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{refreshError}</p>}
      {campaign.status === 'sending' && (
        <p role="status" className="flex items-center gap-2 rounded-md bg-indigo-50 p-3 text-xs text-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-200">
          <Loader2 className="h-4 w-4 animate-spin" />
          Campania rulează pe server, cu maximum un email la 60 de secunde în total. Puteți închide pagina; progresul se actualizează automat.
        </p>
      )}
      {campaign.status === 'paused' && (
        <p className="text-xs text-slate-500">
          Campania este pe pauză. Un email rezervat înainte de oprire se poate finaliza; nu se vor rezerva emailuri noi.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="Destinatari" value={campaign.recipients.length} />
        <StatCard label="Trimise" value={sentCount} />
        <StatCard label="Eșuate" value={failedCount} />
        <StatCard label="Rămase" value={pendingCount} />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">{campaign.subject}</CardTitle>
            <p className="mt-1 text-xs text-slate-500">
              Status: {campaignStatusLabels[campaign.status]} · Creată la {new Date(campaign.created_at).toLocaleString('ro-RO')}
              {campaign.sent_at && ` · Încheiată la ${new Date(campaign.sent_at).toLocaleString('ro-RO')}`}
            </p>
          </div>
          <Badge variant={campaign.status === 'sent' ? 'success' : campaign.status === 'failed' ? 'destructive' : campaign.status === 'sending' ? 'warning' : 'secondary'}>
            {campaignStatusLabels[campaign.status]}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <h2 className="text-sm font-semibold">Previzualizare în căsuța destinatarului</h2>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-900">
            <div className="space-y-1 border-b border-slate-200 p-4 text-sm">
              <p className="break-words font-semibold">{campaign.subject}</p>
              <p className="break-words text-xs"><span className="text-slate-500">De la: </span>{campaign.previewFrom}</p>
              <p className="text-xs text-slate-500">Către: fiecare destinatar, individual</p>
            </div>
            <iframe
              title="Previzualizare email campanie"
              srcDoc={campaign.previewHtml}
              sandbox=""
              referrerPolicy="no-referrer"
              className="h-[28rem] w-full border-0 bg-white"
            />
          </div>
          <p className="text-xs text-slate-500">
            Previzualizarea folosește același HTML ca emailul trimis. Aspectul poate varia ușor între Gmail, Outlook și alți clienți de email.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trimite email de test</CardTitle>
          <p className="text-xs text-slate-500">
            Trimite același subiect și mesaj doar la adresa introdusă, fără să pornească campania sau să modifice lista și statisticile destinatarilor.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={sendTest} className="flex flex-wrap items-end gap-3">
            <label htmlFor="campaign-test-email" className="min-w-0 flex-1 text-xs font-medium">
              Adresă de email pentru test
              <Input
                id="campaign-test-email"
                type="email"
                required
                maxLength={254}
                placeholder="nume@exemplu.ro"
                value={testEmail}
                onChange={(event) => {
                  setTestEmail(event.target.value);
                  setTestError(null);
                  setTestSuccess(null);
                  setTestWarning(null);
                }}
                disabled={testing || working}
                className="mt-1.5"
              />
            </label>
            <Button type="submit" disabled={testing || working || !testEmail.trim()} className="gap-2">
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {testing ? 'Se trimite testul...' : 'Trimite email de test'}
            </Button>
          </form>
          {testError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{testError}</p>}
          {testSuccess && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{testSuccess}</p>}
          {testWarning && <p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{testWarning}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base">Destinatari și rezultate</CardTitle>
            {canSend && (
              <Button type="button" variant="outline" size="sm" disabled={working || testing || hasInFlightRecipient} onClick={editRecipients} className="gap-2">
                <Pencil className="h-4 w-4" /> Modifică destinatarii
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {hasInFlightRecipient && canSend
              ? 'Lista poate fi editată după finalizarea emailului deja rezervat.'
              : 'Lista poate fi modificată în Ciornă sau Pe pauză. Destinatarii cu trimiteri finalizate sau eșuate sunt păstrați în istoric.'}
          </p>
          {recipientsSuccess && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{recipientsSuccess}</p>}
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[34rem] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 bg-slate-50 dark:bg-slate-950">
                <TableRow>
                  <TableHead className="text-xs">Destinatar</TableHead>
                  <TableHead className="text-xs">Status</TableHead>
                  <TableHead className="text-xs">Detalii</TableHead>
                  <TableHead className="text-xs">Data trimiterii</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaign.recipients.map((recipient) => (
                  <TableRow key={recipient.id}>
                    <TableCell className="text-xs">
                      <span className="block font-medium">{recipient.name || '—'}</span>
                      <span className="text-slate-500">{recipient.email}</span>
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        {recipient.status === 'sent' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : recipient.status === 'failed' ? <CircleAlert className="h-3.5 w-3.5 text-red-600" /> : null}
                        {recipientStatusLabels[recipient.status]}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-md break-words text-xs text-red-600 dark:text-red-400">{recipient.error || '—'}</TableCell>
                    <TableCell className="text-xs text-slate-500">{recipient.sent_at ? new Date(recipient.sent_at).toLocaleString('ro-RO') : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={recipientsOpen} onOpenChange={(open) => { if (!working) setRecipientsOpen(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifică destinatarii</DialogTitle>
            <DialogDescription>
              Modificați adresele în așteptare sau adăugați altele, câte una pe rând. Destinatarii deja trimiși sau eșuați rămân în istoric, chiar dacă nu apar în câmp; includerea lor în listă nu îi retrimite automat.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveRecipients} className="space-y-4">
            <label htmlFor="edit-campaign-recipients" className="block text-xs font-medium">
              Destinatari în așteptare
              <Textarea
                id="edit-campaign-recipients"
                required
                rows={10}
                maxLength={256 * 1024}
                value={recipientsText}
                onChange={(event) => setRecipientsText(event.target.value)}
                disabled={working}
                aria-describedby="edit-campaign-recipients-help"
                className="mt-1.5 font-mono text-xs"
              />
            </label>
            <p id="edit-campaign-recipients-help" className="text-xs text-slate-500">
              Cel puțin o adresă în așteptare. Maximum 1.000 de destinatari în total, inclusiv istoricul; duplicatele sunt eliminate automat.
            </p>
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" required checked={recipientConsent} onChange={(event) => setRecipientConsent(event.target.checked)} disabled={working} />
              Confirm consimțământul explicit pentru adresele din lista actualizată.
            </label>
            {recipientsError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{recipientsError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={working} onClick={() => setRecipientsOpen(false)}>Anulează</Button>
              <Button type="submit" disabled={working || !recipientConsent} className="gap-2">
                {working && <Loader2 className="h-4 w-4 animate-spin" />} Salvează destinatarii
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmMode !== null} onOpenChange={(open) => { if (!open) setConfirmMode(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmMode === 'retry' ? 'Reîncercați emailurile eșuate?' : 'Porniți campania?'}</DialogTitle>
            <DialogDescription>
              {confirmMode === 'retry'
                ? `Se vor reîncerca ${failedCount} emailuri eșuate, la cel puțin 60 de secunde distanță. Verificați în SMTP trimiterile marcate ca incerte, pentru a evita duplicatele.`
                : `Campania va fi procesată automat pe server pentru ${pendingCount} destinatari, cu o limită globală de un email la 60 de secunde. Primul email va fi trimis la următoarea execuție a schedulerului. Emailurile deja expediate nu pot fi anulate.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmMode(null)}>Anulează</Button>
            <Button
              disabled={working}
              onClick={() => processCampaign(confirmMode === 'retry')}
              className="gap-2 bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Send className="h-4 w-4" /> Confirmă pornirea
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
      </CardContent>
    </Card>
  );
}
