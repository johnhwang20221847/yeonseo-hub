// npm run dev 에서도 배포 사이트와 같은 관리자 API(/api/admin/*)가 동작하게 하는 Vite 플러그인.
// 로컬에서는 게시물을 프로젝트 파일에 바로 저장한다(ADMIN_RUNTIME=local).
import { loadEnv } from 'vite';

const MAX_BODY_BYTES = 8 * 1024 * 1024;

async function toWebRequest(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('body too large');
    chunks.push(chunk);
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else if (value !== undefined) headers.set(key, value);
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(new URL(req.url, `http://${req.headers.host || 'localhost'}`), {
    method: req.method,
    headers,
    body: hasBody ? Buffer.concat(chunks) : undefined,
  });
}

async function sendWebResponse(res, response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.end(Buffer.from(await response.arrayBuffer()));
}

export function adminApiPlugin() {
  return {
    name: 'yeonseo-admin-api',
    apply: 'serve',
    configureServer(server) {
      const { mode, root } = server.config;
      const envDir = server.config.envDir || root;
      // .env, .env.local 등을 요청마다 새로 읽는다(터미널에서 지정한 값이 우선).
      // process.env는 건드리지 않으므로, admin:setup으로 비밀번호를 바꾸면 서버를 다시 켜지 않아도 바로 반영된다.
      const readEnv = () => ({ ...loadEnv(mode, envDir, ''), ADMIN_RUNTIME: 'local', ADMIN_PROJECT_ROOT: root });

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        if (pathname === '/admin' || pathname === '/admin/') {
          req.url = '/admin.html';
          return next();
        }
        if (!pathname.startsWith('/api/admin/')) return next();
        try {
          const { handleAdminRequest } = await server.ssrLoadModule('/server/admin-api.js');
          await sendWebResponse(res, await handleAdminRequest(await toWebRequest(req), readEnv()));
        } catch (error) {
          server.config.logger.error(`[admin] ${error.stack || error}`);
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: '로컬 관리자 서버에서 오류가 났어요.' }));
        }
      });
    },
  };
}
