import { NextRequest, NextResponse } from 'next/server';
import { dispatchNextEmailCampaignMessage } from '@/services/email-campaign-dispatch.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    console.error('Email campaign dispatcher: CRON_SECRET is missing or invalid.');
    return NextResponse.json({ error: 'Motorul de campanii nu este configurat.' }, { status: 503 });
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Neautorizat.' }, { status: 401 });
  }
  try {
    const result = await dispatchNextEmailCampaignMessage();
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Email campaign dispatcher failed:', error);
    return NextResponse.json({ error: 'Procesarea campaniei a eșuat. Verificați jurnalul serverului.' }, { status: 500 });
  }
}
