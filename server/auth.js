// 관리자 로그인: 직접 정한 이메일 + 비밀번호
//
// 환경변수 (npm run admin:setup 이 만들어 줌)
//   ADMIN_EMAIL           관리자 이메일 아이디
//   ADMIN_PASSWORD_HASH   비밀번호의 scrypt 해시 (비밀번호 원문은 어디에도 저장하지 않음)
//   ADMIN_SESSION_SECRET  로그인 쿠키 서명용 무작위 문자열 (32자 이상)
import crypto from 'node:crypto';

const COOKIE_NAME = 'ys_admin';
const SESSION_HOURS = 12;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function getAuthConfig(env = process.env) {
  const email = normalizeEmail(env.ADMIN_EMAIL);
  const passwordHash = (env.ADMIN_PASSWORD_HASH || '').trim();
  const secret = (env.ADMIN_SESSION_SECRET || '').trim();
  if (!email || !passwordHash.startsWith('scrypt:') || secret.length < 32) return null;
  return { email, passwordHash, secret };
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

// "scrypt:N:r:p:salt:key" 형식 (.env 파일에서 '$'가 변수로 해석되지 않도록 ':' 사용)
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password).normalize('NFKC'), salt, SCRYPT.keylen, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join(':');
}

export function verifyPassword(password, stored) {
  const parts = String(stored).split(':');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltText, keyText] = parts;
  const expected = Buffer.from(keyText, 'base64url');
  if (expected.length < 32) return false;
  const actual = crypto.scryptSync(String(password).normalize('NFKC'), Buffer.from(saltText, 'base64url'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return crypto.timingSafeEqual(actual, expected);
}

function sameText(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function verifyCredentials(cfg, email, password) {
  // 이메일이 틀려도 비밀번호 검사를 똑같이 수행해 응답 시간으로 정보를 흘리지 않음
  const emailOk = sameText(normalizeEmail(email), cfg.email);
  const passwordOk = verifyPassword(password || '', cfg.passwordHash);
  return emailOk && passwordOk;
}

// 비밀번호를 바꾸면 이전 로그인 쿠키가 모두 무효가 되도록 해시를 서명 키에 섞음
function signingKey(cfg) {
  return crypto.createHmac('sha256', cfg.secret).update(`${cfg.email}|${cfg.passwordHash}`).digest();
}

export function createSessionToken(cfg) {
  const payload = Buffer.from(JSON.stringify({ sub: cfg.email, exp: Date.now() + SESSION_HOURS * 3600_000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', signingKey(cfg)).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) cookies[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return cookies;
}

export function readSession(request, cfg) {
  if (!cfg) return null;
  const token = parseCookies(request.headers.get('cookie'))[COOKIE_NAME];
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = crypto.createHmac('sha256', signingKey(cfg)).update(payload).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.sub !== cfg.email || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function isLocalhost(request) {
  const host = new URL(request.url).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function sessionCookie(token, request) {
  const secure = isLocalhost(request) ? '' : '; Secure';
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}`;
}

export function clearSessionCookie(request) {
  const secure = isLocalhost(request) ? '' : '; Secure';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

// 다른 사이트에서 보낸 요청(CSRF)을 막기 위해 Origin이 이 사이트인지 확인
export function isSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const allowed = [new URL(request.url).host, request.headers.get('host'), request.headers.get('x-forwarded-host')];
  return allowed.filter(Boolean).includes(originHost);
}
