// 배포 사이트(Netlify)의 관리자 API. 실제 처리는 server/admin-api.js 에서 함.
import { handleAdminRequest } from '../../server/admin-api.js';

export default async (request) => handleAdminRequest(request, process.env);

export const config = {
  path: '/api/admin/*',
};
