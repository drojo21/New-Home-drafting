import type { Config } from '@netlify/functions';
import { aiReady } from '../lib/ai.mts';
import { body, clearCookie, json, passwordMatches, passwordReady, sessionCookie, signedIn } from '../lib/http.mts';
import { socialReady } from '../lib/social.mts';

export default async (req: Request) => {
  if (req.method === 'GET') {
    const ok = signedIn(req);
    return json({ signedIn: ok, passwordReady: passwordReady(), ...(ok ? { ready: { ...aiReady(), posting: socialReady() } } : {}) });
  }
  if (req.method === 'DELETE') return json({ ok: true }, 200, { 'set-cookie': clearCookie(req) });
  const { password } = await body(req).catch(() => ({ password: '' }));
  if (!passwordReady()) return json({ error: 'No password has been set up for this app yet.' }, 503);
  if (!passwordMatches(password)) return json({ error: 'That password is not right.' }, 401);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(req) });
};

export const config: Config = {
  path: '/api/session',
  method: ['GET', 'POST', 'DELETE'],
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 100 },
};
