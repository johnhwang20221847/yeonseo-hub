// 작업 페이지 링크에서 제목·설명·본문 일부를 읽어 AI 참고 자료로 씀
import dns from 'node:dns/promises';
import net from 'node:net';
import { HttpError } from './http.js';

const MAX_HTML_BYTES = 1_500_000;
const MAX_TEXT_CHARS = 6000;
const MAX_REDIRECTS = 5;

// 공개 인터넷이 아닌 주소(내 컴퓨터·내부망·클라우드 내부 주소)로는 요청하지 않음 (SSRF 방지)
const PRIVATE_RANGES = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) {
  PRIVATE_RANGES.addSubnet(address, prefix, 'ipv4'); // ::ffff:127.0.0.1 같은 IPv6 표기에도 적용됨
}
for (const [address, prefix] of [
  ['::', 127], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
]) {
  PRIVATE_RANGES.addSubnet(address, prefix, 'ipv6');
}

export function isPublicAddress(address) {
  const family = net.isIP(address);
  return family !== 0 && !PRIVATE_RANGES.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

class BlockedAddressError extends Error {}

// 호스트 이름이 가리키는 IP를 모두 확인해 하나라도 내부 주소면 거절
async function assertPublicHost(url, lookup) {
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
  const addresses = net.isIP(host) ? [host] : (await lookup(host, { all: true })).map((entry) => entry.address);
  if (addresses.length === 0 || !addresses.every(isPublicAddress)) throw new BlockedAddressError();
}

export function parseHttpUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw new HttpError(400, '작업 페이지 링크 형식이 올바르지 않아요.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HttpError(400, 'http:// 또는 https:// 로 시작하는 링크만 넣을 수 있어요.');
  }
  return url;
}

async function readLimited(response, maxBytes) {
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder('utf-8').decode(Buffer.concat(chunks).subarray(0, maxBytes));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…' };
function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

const clean = (text) => decodeEntities(text.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function readAttrs(tag) {
  const attrs = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '');
  }
  return attrs;
}

export function extractPage(html) {
  const meta = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = readAttrs(m[0]);
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content && !meta[key]) meta[key] = attrs.content.trim();
  }
  const title = clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const headings = [...html.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
    .map((m) => clean(m[2]))
    .filter(Boolean)
    .slice(0, 30);
  const imageAlts = [...html.matchAll(/<img\b[^>]*>/gi)]
    .map((m) => readAttrs(m[0]).alt?.trim())
    .filter(Boolean)
    .slice(0, 15);

  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const lines = decodeEntities(body)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let text = lines.join('\n');
  const truncated = text.length > MAX_TEXT_CHARS;
  if (truncated) text = text.slice(0, MAX_TEXT_CHARS);

  return {
    title,
    description: meta.description || meta['og:description'] || '',
    ogTitle: meta['og:title'] || '',
    headings,
    imageAlts,
    text,
    truncated,
  };
}

const discard = (response) => response.body?.cancel().catch(() => {});

// 실패해도 AI 분석은 Markdown만으로 계속할 수 있도록 오류를 던지지 않고 결과에 담음.
// 다른 주소로 넘기는 응답(redirect)도 한 번에 따라가지 않고, 단계마다 주소를 다시 확인함
export async function fetchPage(url, { fetchImpl = fetch, lookup = dns.lookup } = {}) {
  const signal = AbortSignal.timeout(8000);
  try {
    let current = new URL(url);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await assertPublicHost(current, lookup);
      const response = await fetchImpl(current, {
        redirect: 'manual',
        signal,
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; YeonseoArchive/1.0; +https://yeonseohwang.xyz)',
          accept: 'text/html,application/xhtml+xml',
        },
      });
      const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (location) {
        discard(response);
        current = new URL(location, current);
        if (current.protocol !== 'http:' && current.protocol !== 'https:') {
          return { ok: false, reason: '페이지가 http(s)가 아닌 주소로 넘겨요.' };
        }
        continue;
      }
      if (!response.ok) {
        discard(response);
        return { ok: false, reason: `페이지가 ${response.status} 응답을 보냈어요.` };
      }
      const type = response.headers.get('content-type') || '';
      if (!type.includes('html')) {
        discard(response);
        return { ok: false, reason: 'HTML 페이지가 아니에요.' };
      }
      const html = await readLimited(response, MAX_HTML_BYTES);
      return { ok: true, finalUrl: current.toString(), ...extractPage(html) };
    }
    return { ok: false, reason: '페이지가 다른 주소로 너무 여러 번 넘겨요.' };
  } catch (error) {
    if (error instanceof BlockedAddressError) return { ok: false, reason: '공개된 인터넷 주소의 페이지만 읽을 수 있어요.' };
    return { ok: false, reason: error.name === 'TimeoutError' ? '페이지 응답이 8초 안에 오지 않았어요.' : '페이지를 불러오지 못했어요.' };
  }
}
