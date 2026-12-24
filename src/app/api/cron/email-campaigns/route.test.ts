import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock('@/services/email-campaign-dispatch.service', () => ({
  dispatchNextEmailCampaignMessage: mocks.dispatch,
}));

describe('email campaign cron endpoint', () => {
  const secret = 'test-secret-with-at-least-16-characters';
  const request = (authorization?: string) => new NextRequest('https://app.example.com/api/cron/email-campaigns', {
    method: 'POST',
    headers: authorization ? { authorization } : {},
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('CRON_SECRET', secret);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it.each([undefined, 'Bearer invalid'])('rejects unauthorized calls', async (authorization) => {
    expect((await POST(request(authorization))).status).toBe(401);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('fails closed when no secret is configured', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await POST(request('Bearer undefined'))).status).toBe(503);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('dispatches once for an authenticated request and prevents caching', async () => {
    mocks.dispatch.mockResolvedValueOnce({ status: 'idle' });
    const response = await POST(request(`Bearer ${secret}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'idle' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
  });

  it('logs worker errors and reports failure instead of returning success', async () => {
    mocks.dispatch.mockRejectedValueOnce(new Error('DB error'));
    const response = await POST(request(`Bearer ${secret}`));

    expect(response.status).toBe(500);
    expect(console.error).toHaveBeenCalled();
    expect(JSON.stringify(await response.json())).not.toContain('DB error');
  });
});
