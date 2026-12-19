// ─────────────────────────────────────────────────────────────
// Google sign-in (OpenID Connect, authorization code + PKCE).
// Sessions are a signed, HttpOnly cookie: no database needed.
//
// Turned on when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
// Optional: PUBLIC_URL (e.g. https://nocturne.example.com),
//           SESSION_SECRET (defaults to a key derived from the client secret),
//           ALLOWED_EMAILS ("a@x.com, b@y.com, @family.org" to restrict who may enter).
// ─────────────────────────────────────────────────────────────
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface User {
  sub: string;
  email: string;
  name: string;
  given: string;
  picture?: string;
  exp: number; // ms epoch
}

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
export const AUTH_ENABLED = !!(CLIENT_ID && CLIENT_SECRET);

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token'; // overridable for tests
const SESSION_COOKIE = 'nct_session';
const FLOW_COOKIE = 'nct_oauth';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const FLOW_MS = 10 * 60 * 1000;

const KEY: Buffer = process.env.SESSION_SECRET
  ? createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : CLIENT_SECRET
    ? Buffer.from(hkdfSync('sha256', CLIENT_SECRET, 'nocturne', 'session-cookie-v1', 32))
    : randomBytes(32);

const ALLOWED = (process.env.ALLOWED_EMAILS ?? '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

export function isAllowed(email: string) {
  if (!ALLOWED.length) return true;
  const e = email.toLowerCase();
  return ALLOWED.some((a) => (a.startsWith('@') ? e.endsWith(a) : e === a));
}

// ── Signed values ───────────────────────────────────────────
function sign(obj: object) {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const mac = createHmac('sha256', KEY).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign<T extends { exp: number }>(value: string | undefined): T | null {
  if (!value) return null;
  const [body, mac] = value.split('.');
  if (!body || !mac) return null;
  // Compare the encoded strings, so only the one canonical spelling is accepted.
  const want = Buffer.from(createHmac('sha256', KEY).update(body).digest('base64url'));
  const got = Buffer.from(mac);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const obj = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    return obj.exp > Date.now() ? obj : null;
  } catch {
    return null;
  }
}

// ── Cookies ─────────────────────────────────────────────────
export function parseCookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isHttps(req: IncomingMessage) {
  const fwd = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  return fwd === 'https' || (process.env.PUBLIC_URL ?? '').startsWith('https://');
}

function setCookie(res: ServerResponse, req: IncomingMessage, name: string, value: string, maxAgeMs: number) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (isHttps(req)) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  res.setHeader('Set-Cookie', [...list, parts.join('; ')]);
}

/** The signed-in user, or null. Always null when sign-in is not configured. */
export function currentUser(req: IncomingMessage): User | null {
  if (!AUTH_ENABLED) return null;
  const u = unsign<User>(parseCookies(req)[SESSION_COOKIE]);
  return u && isAllowed(u.email) ? u : null;
}

function baseUrl(req: IncomingMessage) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const proto = isHttps(req) ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost');
  return `${proto}://${host}`;
}

/** Only same-site paths, so a crafted link can't bounce a fresh session elsewhere. */
export function safeNext(raw: string | null | undefined) {
  const n = raw ?? '/';
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') && !n.startsWith('/auth/') ? n : '/';
}

function redirect(res: ServerResponse, to: string) {
  res.writeHead(302, { location: to, 'cache-control': 'no-store' });
  res.end();
}

function html(res: ServerResponse, status: number, body: string) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

// ── Routes ──────────────────────────────────────────────────
/** Handles /login and /auth/*. Returns true when it answered the request. */
export async function handleAuth(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname;
  if (path !== '/login' && !path.startsWith('/auth/')) return false;

  if (path === '/auth/me') {
    const u = currentUser(req);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ enabled: AUTH_ENABLED, user: u && { email: u.email, name: u.name, given: u.given, picture: u.picture } }));
    return true;
  }

  if (!AUTH_ENABLED) {
    redirect(res, '/');
    return true;
  }

  if (path === '/login') {
    const next = safeNext(url.searchParams.get('next'));
    const asked = url.searchParams.get('lang');
    if (asked === 'en' || asked === 'ar') setCookie(res, req, 'nct_lang', asked, 365 * 24 * 60 * 60 * 1000);
    if (currentUser(req)) redirect(res, next);
    else html(res, 200, loginPage({ next, error: url.searchParams.get('error'), lang: pageLang(req, asked) }));
    return true;
  }

  if (path === '/auth/logout') {
    setCookie(res, req, SESSION_COOKIE, '', 0);
    redirect(res, '/login');
    return true;
  }

  if (path === '/auth/google') {
    const state = randomBytes(16).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const next = safeNext(url.searchParams.get('next'));
    setCookie(res, req, FLOW_COOKIE, sign({ state, verifier, next, exp: Date.now() + FLOW_MS }), FLOW_MS);
    const q = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: `${baseUrl(req)}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    redirect(res, `${AUTHORIZE_URL}?${q}`);
    return true;
  }

  if (path === '/auth/google/callback') {
    const flow = unsign<{ state: string; verifier: string; next: string; exp: number }>(parseCookies(req)[FLOW_COOKIE]);
    setCookie(res, req, FLOW_COOKIE, '', 0);
    const fail = (code: string) => redirect(res, `/login?error=${code}`);
    if (url.searchParams.get('error')) return fail('cancelled'), true;
    const code = url.searchParams.get('code');
    if (!flow || !code || url.searchParams.get('state') !== flow.state) return fail('expired'), true;

    try {
      const r = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          redirect_uri: `${baseUrl(req)}/auth/google/callback`,
          grant_type: 'authorization_code',
          code_verifier: flow.verifier,
        }),
      });
      if (!r.ok) {
        console.warn('Google token exchange failed', r.status, (await r.text()).slice(0, 300));
        return fail('failed'), true;
      }
      const { id_token } = (await r.json()) as { id_token?: string };
      // The ID token came straight from Google's token endpoint over TLS, so per
      // OpenID Connect its claims can be trusted after these checks.
      const claims = JSON.parse(Buffer.from(String(id_token).split('.')[1] ?? '', 'base64url').toString('utf8')) as {
        iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean;
        name?: string; given_name?: string; picture?: string;
      };
      const issOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
      if (!issOk || claims.aud !== CLIENT_ID || !claims.sub || !claims.email || !claims.email_verified || (claims.exp ?? 0) * 1000 < Date.now()) {
        return fail('failed'), true;
      }
      if (!isAllowed(claims.email)) return fail('not-invited'), true;
      const user: User = {
        sub: claims.sub,
        email: claims.email,
        name: claims.name ?? claims.email,
        given: claims.given_name ?? (claims.name ?? '').split(' ')[0] ?? '',
        picture: claims.picture,
        exp: Date.now() + SESSION_MS,
      };
      setCookie(res, req, SESSION_COOKIE, sign(user), SESSION_MS);
      redirect(res, safeNext(flow.next));
    } catch (e) {
      console.warn('Google sign-in error', e);
      fail('failed');
    }
    return true;
  }

  res.writeHead(404);
  res.end();
  return true;
}

// ── Sign-in page (self-contained: nothing else loads before sign-in) ──
type Lang = 'en' | 'ar';

/** ?lang= wins, then the game's own language cookie, then the browser's languages. */
function pageLang(req: IncomingMessage, asked: string | null): Lang {
  if (asked === 'en' || asked === 'ar') return asked;
  const c = parseCookies(req).nct_lang;
  if (c === 'en' || c === 'ar') return c;
  return /^\s*ar\b/i.test(String(req.headers['accept-language'] ?? '')) ? 'ar' : 'en';
}

const TEXT: Record<Lang, Record<string, string>> = {
  en: {
    title: 'Sign in · Nocturne',
    tagline: 'A parlour game of secrets, suspicion and moonlight.',
    prompt: 'Sign in to take your seat at the table.',
    button: 'Sign in with Google',
    fine: 'We only use your name and email to seat you at the table.',
    other: 'العربية',
    cancelled: 'Sign-in was cancelled. Try again when you are ready.',
    expired: 'That sign-in link expired. Please try again.',
    failed: 'Google sign-in did not complete. Please try again.',
    'not-invited': 'This Google account is not on the guest list for this table.',
  },
  ar: {
    title: 'تسجيل الدخول · Nocturne',
    tagline: 'لعبة مجالس للأسرار والشكوك وضوء القمر.',
    prompt: 'سجّل الدخول لتأخذ مقعدك إلى الطاولة.',
    button: 'تسجيل الدخول عبر Google',
    fine: 'نستخدم اسمك وبريدك الإلكتروني فقط لإجلاسك إلى الطاولة.',
    other: 'English',
    cancelled: 'أُلغي تسجيل الدخول. حاول مجددًا متى شئت.',
    expired: 'انتهت صلاحية رابط تسجيل الدخول. حاول مجددًا.',
    failed: 'لم يكتمل تسجيل الدخول عبر Google. حاول مجددًا.',
    'not-invited': 'حساب Google هذا ليس ضمن قائمة المدعوين إلى هذه الطاولة.',
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function loginPage({ next, error, lang }: { next: string; error: string | null; lang: Lang }) {
  const T = TEXT[lang];
  const other: Lang = lang === 'ar' ? 'en' : 'ar';
  const msg = error ? T[error] ?? T.failed : '';
  const href = `/auth/google?next=${encodeURIComponent(next)}`;
  const switchHref = `/login?next=${encodeURIComponent(next)}&lang=${other}${error ? `&error=${encodeURIComponent(error)}` : ''}`;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(T.title)}</title>
<meta name="theme-color" content="#0b0e14">
<meta name="robots" content="noindex">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b0e14'/%3E%3Cpath d='M38 15a17 17 0 1 0 9 24 14 14 0 1 1-9-24Z' fill='none' stroke='%23d4af37' stroke-width='3'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Cormorant+Garamond:ital,wght@1,500&family=Inter:wght@400;500&family=Amiri:wght@400;700&family=IBM+Plex+Sans+Arabic:wght@400;500&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{background:radial-gradient(120% 80% at 50% 0%,#121827 0%,#0b0e14 60%);color:#eae6df;font:15px/1.5 Inter,"IBM Plex Sans Arabic",system-ui,-apple-system,"Segoe UI",sans-serif;display:grid;place-items:center;padding:24px max(16px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));-webkit-font-smoothing:antialiased}
.glow{position:fixed;top:-160px;inset-inline-end:-10%;width:620px;height:620px;border-radius:50%;background:radial-gradient(circle,rgb(212 175 55/.12),rgb(212 175 55/.04) 35%,transparent 65%);pointer-events:none}
.lang{position:fixed;top:max(14px,env(safe-area-inset-top));inset-inline-end:16px;color:rgb(234 230 223/.64);font-size:14px;text-decoration:none;padding:8px 12px;border-radius:10px}
.lang:hover{color:#eae6df;background:rgb(255 255 255/.05)}
main{position:relative;width:min(100%,400px);text-align:center}
.sigil{color:#d4af37;width:88px;height:88px;margin:0 auto 22px;animation:breathe 5s ease-in-out infinite}
h1{font:700 44px/1 Cinzel,Georgia,serif;letter-spacing:.12em;margin:0;background:linear-gradient(180deg,#f0dc9a 0%,#d4af37 55%,#9b7d22 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.tag{font:italic 500 21px/1.35 "Cormorant Garamond",Amiri,Georgia,serif;color:rgb(234 230 223/.64);margin:12px 0 34px}
[dir=rtl] .tag{font-style:normal;font-size:20px;line-height:1.6}
.card{background:rgb(21 27 38/.72);border:1px solid rgb(255 255 255/.08);border-radius:24px;padding:28px 24px;backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);box-shadow:0 18px 50px -20px #000}
.card p{margin:0 0 20px;color:rgb(234 230 223/.7);font-size:14px}
.g{display:flex;align-items:center;justify-content:center;gap:12px;height:48px;padding:0 20px;border-radius:12px;background:#fff;color:#1f1f1f;font:500 15px Inter,"IBM Plex Sans Arabic",system-ui,sans-serif;text-decoration:none;border:1px solid #dadce0;transition:box-shadow .2s,transform .1s}
.g:hover{box-shadow:0 6px 24px -8px rgb(212 175 55/.6)}
.g:active{transform:scale(.98)}
.g:focus-visible,.lang:focus-visible{outline:2px solid #d4af37;outline-offset:3px}
.err{margin:0 0 18px;padding:10px 14px;border-radius:12px;border:1px solid rgb(179 58 59/.6);background:rgb(158 42 43/.15);color:#f0c9c4;font-size:13.5px}
.card .fine{margin:22px 0 0;font-size:12px;color:rgb(234 230 223/.4)}
@keyframes breathe{0%,100%{transform:scale(1);opacity:.85}50%{transform:scale(1.04);opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<div class="glow" aria-hidden="true"></div>
<a class="lang" href="${esc(switchHref)}" lang="${other}">${esc(T.other)}</a>
<main>
  <svg class="sigil" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
    <circle cx="32" cy="32" r="22" opacity=".35"/><circle cx="32" cy="32" r="30" opacity=".18"/>
    <path d="M38 15a17 17 0 1 0 9 24 14 14 0 1 1-9-24Z" stroke-width="1.6"/>
    <path d="M28 26l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1Z" fill="currentColor" stroke="none"/>
  </svg>
  <h1 dir="ltr">NOCTURNE</h1>
  <p class="tag">${esc(T.tagline)}</p>
  <div class="card">
    ${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : `<p>${esc(T.prompt)}</p>`}
    <a class="g" href="${esc(href)}">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
      ${esc(T.button)}
    </a>
    <p class="fine">${esc(T.fine)}</p>
  </div>
</main>
</body>
</html>`;
}
