// 관리자 API 공용 도우미 (Netlify Functions와 로컬 Vite 서버가 함께 씀)

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
}

export async function readJson(request, maxChars) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    throw new HttpError(415, 'JSON 형식으로 보내 주세요.');
  }
  const text = await request.text();
  if (text.length > maxChars) {
    throw new HttpError(413, '보낸 내용이 너무 커요. 이미지나 Markdown 파일 크기를 줄여 주세요.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, '보낸 내용을 읽을 수 없어요.');
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
