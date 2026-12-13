// 관리자 페이지에서 받은 값 검사·정리
import { BASE_CATEGORIES } from '../src/data/categories.js';
import { HttpError } from './http.js';
import { parseHttpUrl } from './page-fetch.js';

export { BASE_CATEGORIES };

export const MAX_MARKDOWN_CHARS = 200_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = {
  'image/webp': { ext: 'webp', check: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  'image/jpeg': { ext: 'jpg', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', check: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/gif': { ext: 'gif', check: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
};

export function uniqueCategories(projects) {
  return [...new Set(projects.map((p) => p.category).filter(Boolean))];
}

// 이미지 형식·크기 확인 (파일 내용의 시그니처까지 확인해 이미지가 아닌 파일은 거절)
export function validateImage(image, { required = true } = {}) {
  if (!image || !image.data) {
    if (required) throw new HttpError(400, '대표 이미지를 넣어 주세요.');
    return null;
  }
  const type = IMAGE_TYPES[image.mediaType];
  if (!type) throw new HttpError(400, 'WebP, JPG, PNG, GIF 이미지만 쓸 수 있어요.');
  const bytes = Buffer.from(String(image.data), 'base64');
  if (bytes.length === 0 || !type.check(bytes)) throw new HttpError(400, '이미지 파일을 읽을 수 없어요.');
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, '이미지가 4MB보다 커요.');
  return { data: bytes.toString('base64'), mediaType: image.mediaType, ext: type.ext, bytes: bytes.length };
}

export function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

export function uniqueId(projects, wanted) {
  const base = slugify(wanted) || 'project';
  const taken = new Set(projects.map((p) => p.id));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

// 기존 카테고리와 대소문자만 다르면 기존 철자로 맞춤
export function matchCategory(category, existing) {
  const name = String(category || '').trim();
  const same = existing.find((c) => c.toLowerCase() === name.toLowerCase());
  return { category: same || name, isNew: !same };
}

function text(value, { field, min = 0, max }) {
  const out = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (out.length < min) throw new HttpError(400, `${field}을(를) 입력해 주세요.`);
  if (out.length > max) throw new HttpError(400, `${field}은(는) ${max}자 이하로 써 주세요.`);
  return out;
}

export function normalizeTags(tags, category = '') {
  const list = Array.isArray(tags) ? tags : String(tags || '').split(',');
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const tag = String(raw).replace(/\s+/g, ' ').trim().slice(0, 30);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key) || key === category.toLowerCase()) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.slice(0, 10);
}

export function normalizeYear(value) {
  const year = Number(value);
  const max = new Date().getFullYear() + 1;
  return Number.isInteger(year) && year >= 1990 && year <= max ? year : undefined;
}

// 게시할 프로젝트 데이터 정리. id는 저장 직전에 기존 목록과 겹치지 않게 다시 정함
export function normalizeProject(raw) {
  const url = parseHttpUrl(raw.url).toString();
  const category = text(raw.category, { field: '카테고리', min: 1, max: 40 });
  const project = {
    id: slugify(raw.slug || raw.title) || 'project',
    title: text(raw.title, { field: '제목', min: 1, max: 80 }),
    url,
    thumbBg: /^#[0-9a-f]{6}$/i.test(raw.thumbBg || '') ? raw.thumbBg.toLowerCase() : '#efefef',
    fit: ['cover', 'contain', 'icon'].includes(raw.fit) ? raw.fit : 'cover',
    category,
    tags: normalizeTags(raw.tags, category),
    description: text(raw.description, { field: '짧은 소개', max: 120 }),
    year: normalizeYear(raw.year),
    featured: raw.featured === true ? true : undefined,
    addedAt: new Date().toISOString().slice(0, 10),
  };
  return project;
}
