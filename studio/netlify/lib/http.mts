import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

/** An error whose message is safe and useful to show in the app. */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

const COOKIE = 'studio';
const DAYS = 30;
const password = () => process.env.STUDIO_PASSWORD ?? '';
export const passwordReady = () => password().length >= 10;
const sha = (s: string) => createHash('sha256').update(s).digest();
const sign = (v: string) => createHmac('sha256', `studio-session:${password()}`).update(v).digest('hex');

export const passwordMatches = (given: unknown) =>
  passwordReady() && typeof given === 'string' && timingSafeEqual(sha(given), sha(password()));

const cookie = (req: Request, value: string, age: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;

export function sessionCookie(req: Request) {
  const expires = String(Date.now() + DAYS * 864e5);
  return cookie(req, `${expires}.${sign(expires)}`, DAYS * 86400);
}
export const clearCookie = (req: Request) => cookie(req, '', 0);

export function signedIn(req: Request): boolean {
  if (!passwordReady()) return false;
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [expires, mac] = (raw ?? '').split('.');
  if (!expires || !mac || !(Number(expires) > Date.now())) return false;
  return timingSafeEqual(sha(mac), sha(sign(expires)));
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });

export async function body(req: Request): Promise<Record<string, unknown>> {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new UserError('That request was not readable.');
  return data as Record<string, unknown>;
}

export const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

type Handler = (req: Request, context: { params: Record<string, string> }) => Promise<Response>;

/** Requires a signed-in owner, and turns errors into readable messages. */
export const privateRoute = (handler: Handler): Handler => async (req, context) => {
  if (!signedIn(req)) return json({ error: 'Please sign in.' }, 401);
  // JSON or raw bytes only: browsers can't send those across sites without permission.
  if (req.method !== 'GET' && (req.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin') {
    return json({ error: 'Blocked.' }, 403);
  }
  try {
    return await handler(req, context);
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong on our side. Please try again.' }, 500);
  }
};
