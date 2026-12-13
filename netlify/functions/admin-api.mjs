// 배포 사이트(Netlify)의 관리자 API. 실제 처리는 server/admin-api.js 에서 함.
import { handleAdminRequest } from '../../server/admin-api.js';

export default async (request) => handleAdminRequest(request, process.env);

export const config = {
  path: '/api/admin/*',
  // 같은 IP에서 1분에 20번까지만 받음 (비밀번호 대입·AI 호출 남용 방지). 넘으면 Netlify가 429로 막음
  rateLimit: {
    windowLimit: 20,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
