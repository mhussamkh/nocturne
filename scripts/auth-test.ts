// End-to-end test of Google sign-in against a stand-in Google token endpoint: npm run test:auth
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:http';
import { io } from 'socket.io-client';

const CID = 'test-client.apps.googleusercontent.com';
let pass = 0, failN = 0;
const ok = (c: boolean, m: string) => { c ? pass++ : failN++; console.log(c ? '  ✓' : '  ✗', m); };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const tokens: Record<string, object> = {
  good: { iss: 'https://accounts.google.com', aud: CID, sub: '111', email: 'hussam@gmail.com', email_verified: true, name: 'Hussam Al Khatib', given_name: 'Hussam', picture: 'https://lh3.googleusercontent.com/a/ACg8ocK-test=s96-c', exp: now() + 3600 },
  badpic: { iss: 'https://accounts.google.com', aud: CID, sub: '666', email: 'p@gmail.com', email_verified: true, name: 'Pix', given_name: 'Pix', picture: 'https://evil.example/track.gif', exp: now() + 3600 },
  other: { iss: 'https://accounts.google.com', aud: CID, sub: '222', email: 'rima@family.org', email_verified: true, name: 'Rima K', given_name: 'Rima', exp: now() + 3600 },
  badaud: { iss: 'https://accounts.google.com', aud: 'someone-else', sub: '333', email: 'x@gmail.com', email_verified: true, exp: now() + 3600 },
  unverified: { iss: 'https://accounts.google.com', aud: CID, sub: '444', email: 'y@gmail.com', email_verified: false, exp: now() + 3600 },
};
let lastBody = '';
const mock = createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    lastBody = body;
    const p = new URLSearchParams(body);
    const t = tokens[p.get('code') ?? ''];
    if (!t || p.get('client_secret') !== 'testsecret' || !p.get('code_verifier')) { res.writeHead(400); return res.end('bad'); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id_token: `${b64({ alg: 'RS256' })}.${b64(t)}.sig`, access_token: 'x' }));
  });
}).listen(4999);

function start(port: number, env: Record<string, string>): Promise<ChildProcess> {
  return new Promise((resolve) => {
    const p = spawn('npx', ['tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(port), ...env } });
    p.stdout!.on('data', (d) => String(d).includes('Nocturne server on') && resolve(p));
    p.stderr!.on('data', (d) => process.stderr.write(d));
  });
}
const get = (port: number, path: string, cookie = '') =>
  fetch(`http://localhost:${port}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const cookieOf = (r: Response, name: string) => r.headers.getSetCookie().find((c) => c.startsWith(name + '='))?.split(';')[0] ?? '';

async function signIn(port: number, code: string, next = '/') {
  const a = await get(port, `/auth/google?next=${encodeURIComponent(next)}`);
  const flow = cookieOf(a, 'nct_oauth');
  const state = new URL(a.headers.get('location')!).searchParams.get('state')!;
  const cb = await get(port, `/auth/google/callback?code=${code}&state=${state}`, flow);
  return { cb, session: cookieOf(cb, 'nct_session'), location: cb.headers.get('location') };
}
const sock = (port: number, cookie = '') => new Promise<any>((resolve) => {
  const s = io(`http://localhost:${port}`, { transports: ['websocket'], extraHeaders: cookie ? { cookie } : {}, reconnection: false });
  s.on('connect', () => resolve({ s, err: null }));
  s.on('connect_error', (e) => resolve({ s, err: e.message }));
});

console.log('Open mode (no Google settings)');
const open = await start(3301, {});
ok((await get(3301, '/')).status === 200, 'home page is public');
ok(((await (await get(3301, '/auth/me')).json()) as any).enabled === false, '/auth/me reports sign-in off');
{ const { err, s } = await sock(3301); ok(err === null, 'game connection works without sign-in'); s.close(); }
open.kill();

console.log('Sign-in required');
const env = { GOOGLE_CLIENT_ID: CID, GOOGLE_CLIENT_SECRET: 'testsecret', GOOGLE_TOKEN_URL: 'http://localhost:4999/token' };
const srv = await start(3302, env);
let r = await get(3302, '/');
ok(r.status === 302 && r.headers.get('location') === '/login?next=%2F', 'home redirects to /login');
r = await get(3302, '/?room=ABCD');
ok(r.headers.get('location') === '/login?next=%2F%3Froom%3DABCD', 'invite link survives the redirect');
ok((await get(3302, '/assets/index.js')).status === 401, 'app code is not served before sign-in');
const lp = await (await get(3302, '/login')).text();
ok(lp.includes('Sign in with Google') && lp.includes('/auth/google?next=%2F'), 'sign-in page renders');
ok((await (await get(3302, '/login?error=not-invited')).text()).includes('not on the guest list'), 'error message shows');
{
  const arPage = await (await fetch('http://localhost:3302/login', { headers: { 'accept-language': 'ar-SA,ar;q=0.9' } })).text();
  ok(arPage.includes('dir="rtl"') && arPage.includes('تسجيل الدخول عبر Google'), 'Arabic browsers get the right-to-left Arabic sign-in page');
  const forced = await fetch('http://localhost:3302/login?lang=en', { headers: { 'accept-language': 'ar' } });
  ok((await forced.text()).includes('dir="ltr"') && /nct_lang=en/.test(forced.headers.getSetCookie().join()), 'the language switch on the sign-in page wins and is remembered');
  const byCookie = await (await get(3302, '/login', 'nct_lang=ar')).text();
  ok(byCookie.includes('lang="ar"'), "the game's language choice carries over to the sign-in page");
}
r = await get(3302, '/auth/google?next=%2F%3Froom%3DABCD');
const loc = new URL(r.headers.get('location')!);
ok(loc.origin + loc.pathname === 'https://accounts.google.com/o/oauth2/v2/auth', 'sends you to Google');
ok(loc.searchParams.get('client_id') === CID && loc.searchParams.get('redirect_uri') === 'http://localhost:3302/auth/google/callback'
  && loc.searchParams.get('code_challenge_method') === 'S256' && loc.searchParams.get('scope') === 'openid email profile', 'with client id, callback URL and PKCE');
r = await get(3302, `/auth/google/callback?code=good&state=wrong`, cookieOf(r, 'nct_oauth'));
ok(r.headers.get('location') === '/login?error=expired', 'a forged state is refused');
let s1 = await signIn(3302, 'good', '/?room=ABCD');
ok(s1.location === '/?room=ABCD' && !!s1.session, 'good sign-in sets a session and returns to the invite link');
ok(new URLSearchParams(lastBody).get('code_verifier')!.length > 40, 'PKCE verifier sent to Google');
ok(/HttpOnly/.test(s1.cb.headers.getSetCookie().join()) && /SameSite=Lax/.test(s1.cb.headers.getSetCookie().join()), 'session cookie is HttpOnly + SameSite');
ok((await get(3302, '/', s1.session)).status === 200, 'signed-in visitor gets the game');
const me = (await (await get(3302, '/auth/me', s1.session)).json()) as any;
ok(me.user?.email === 'hussam@gmail.com' && me.user?.given === 'Hussam', '/auth/me returns the Google profile');
ok((await signIn(3302, 'badaud')).location === '/login?error=failed', 'token for another app is refused');
ok((await signIn(3302, 'unverified')).location === '/login?error=failed', 'unverified email is refused');
ok((await signIn(3302, 'good', '//evil.example')).location === '/', 'off-site next is ignored');
const tampered = s1.session.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
ok((await get(3302, '/', tampered)).status === 302, 'tampered signature is refused');
const [ck, val] = s1.session.split('=');
const [body, mac] = decodeURIComponent(val).split('.');
const evil = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), email: 'boss@corp.com' })).toString('base64url');
ok((await get(3302, '/', `${ck}=${encodeURIComponent(evil + '.' + mac)}`)).status === 302, 'edited identity in the cookie is refused');
const out = await get(3302, '/auth/logout', s1.session);
ok(out.headers.get('location') === '/login' && /nct_session=;.*Max-Age=0/.test(out.headers.getSetCookie().join()), 'sign out clears the session');

{ const { err, s } = await sock(3302); ok(err === 'unauthorized', 'game connection refused without sign-in'); s.close(); }
const a = await sock(3302, s1.session);
ok(a.err === null, 'game connection accepted when signed in');
const views: any[] = [];
a.s.on('view', (v: any) => views.push(v));
const created = await a.s.emitWithAck('create', { name: '', emblem: 'moon' });
ok(created.ok && /^[A-Z]{4}$/.test(created.code), `room created (${created.code})`);
await new Promise((r) => setTimeout(r, 150));
const host = views.at(-1)?.players?.[0];
ok(host?.name === 'Hussam', `name defaults to the Google first name (${host?.name})`);
ok(host?.photo === 'https://lh3.googleusercontent.com/a/ACg8ocK-test=s96-c', 'photo comes from the Google account');
const s2 = await signIn(3302, 'other');
const b = await sock(3302, s2.session);
const joined = await b.s.emitWithAck('join', { code: created.code, name: 'Night Owl', emblem: 'raven', usePhoto: false });
await new Promise((r) => setTimeout(r, 150));
const guest = views.at(-1)?.players?.find((x: any) => x.id === joined.playerId);
ok(guest?.name === 'Night Owl' && guest?.photo === null, 'a typed name wins, and the photo can be switched off');
const s3 = await signIn(3302, 'badpic');
const c = await sock(3302, s3.session);
const j3 = await c.s.emitWithAck('join', { code: created.code, emblem: 'rose' });
await new Promise((r) => setTimeout(r, 150));
const pix = views.at(-1)?.players?.find((x: any) => x.id === j3.playerId);
ok(pix?.name === 'Pix' && pix?.photo === null, 'a photo from anywhere but Google is refused');
c.s.close();
const stolen = await b.s.emitWithAck('resume', { code: created.code, token: created.token });
ok(!stolen.ok && stolen.error === 'err.seatOther', 'another account cannot take over your seat');
const a2 = await sock(3302, s1.session);
ok((await a2.s.emitWithAck('resume', { code: created.code, token: created.token })).ok, 'you can reclaim your own seat');
[a, b, a2].forEach((x) => x.s.close());
srv.kill();

console.log('Guest list');
const gl = await start(3303, { ...env, ALLOWED_EMAILS: 'hussam@gmail.com, @family.org' });
ok((await signIn(3303, 'good')).location === '/', 'listed email gets in');
ok((await signIn(3303, 'other')).location === '/', 'listed domain gets in');
tokens.stranger = { ...tokens.good, sub: '555', email: 'stranger@gmail.com' };
ok((await signIn(3303, 'stranger')).location === '/login?error=not-invited', 'everyone else is turned away');
gl.kill(); mock.close();
console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
