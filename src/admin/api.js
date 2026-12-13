// 관리자 API 호출 (/api/admin/*)
async function request(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api/admin/${path}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const error = new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    error.status = 0;
    throw error;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    let message = data?.error;
    if (!message && response.status === 429) message = '요청이 너무 많아요. 1분쯤 기다린 뒤 다시 시도해 주세요.';
    if (!message && response.status === 404) message = '관리자 API를 찾을 수 없어요. npm run dev 또는 배포 사이트에서 열었는지 확인해 주세요.';
    if (!message && (response.status === 502 || response.status === 504)) message = '서버 응답 시간이 초과됐어요. 잠시 뒤 다시 시도해 주세요.';
    const error = new Error(message || `요청이 실패했어요 (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  session: () => request('session'),
  login: (email, password) => request('login', { method: 'POST', body: { email, password } }),
  logout: () => request('logout', { method: 'POST' }),
  analyze: (payload) => request('analyze', { method: 'POST', body: payload }),
  publish: (payload) => request('publish', { method: 'POST', body: payload }),
};
