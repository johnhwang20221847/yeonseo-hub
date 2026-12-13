// 관리자 API 라우터: /api/admin/*
//   GET  session  로그인 상태
//   POST login    이메일·비밀번호 로그인
//   POST logout   로그아웃
//   POST analyze  AI 자동 작성 (Markdown + 링크 + 대표 이미지)
//   POST publish  게시 (이미지 저장 + projects.json 추가)
import * as auth from './auth.js';
import { analyzeProject } from './analyze.js';
import { HttpError, json, readJson, sleep } from './http.js';
import { parseHttpUrl } from './page-fetch.js';
import { getStore, storeMode } from './store.js';
import { MAX_MARKDOWN_CHARS, normalizeProject, validateImage } from './validate.js';

const MAX_BODY_CHARS = 5_500_000; // Netlify 함수 요청 한도(6MB) 안쪽

export async function handleAdminRequest(request, env = process.env) {
  const route = new URL(request.url).pathname.replace(/^\/api\/admin\/?/, '').replace(/\/+$/, '');
  try {
    if (request.method === 'POST' && !auth.isSameOrigin(request)) {
      throw new HttpError(403, '이 사이트에서 보낸 요청만 받을 수 있어요.');
    }
    const cfg = auth.getAuthConfig(env);
    const requireSession = () => {
      if (!auth.readSession(request, cfg)) throw new HttpError(401, '로그인이 필요해요.');
    };

    switch (`${request.method} ${route}`) {
      case 'GET session': {
        const session = auth.readSession(request, cfg);
        return json({
          configured: Boolean(cfg),
          authenticated: Boolean(session),
          ...(session ? { email: cfg.email, mode: storeMode(env) } : {}),
        });
      }

      case 'POST login': {
        if (!cfg) {
          throw new HttpError(503, '관리자 계정이 아직 설정되지 않았어요. README의 “관리자 계정 만들기”를 따라 주세요.');
        }
        const body = await readJson(request, 10_000);
        if (!auth.verifyCredentials(cfg, body.email, body.password)) {
          await sleep(800); // 비밀번호 대입 공격을 늦춤
          throw new HttpError(401, '이메일 또는 비밀번호가 맞지 않아요.');
        }
        return json(
          { configured: true, authenticated: true, email: cfg.email, mode: storeMode(env) },
          200,
          { 'set-cookie': auth.sessionCookie(auth.createSessionToken(cfg), request) }
        );
      }

      case 'POST logout':
        return json({ authenticated: false }, 200, { 'set-cookie': auth.clearSessionCookie(request) });

      case 'POST analyze': {
        requireSession();
        const body = await readJson(request, MAX_BODY_CHARS);
        const markdown = String(body.markdown || '').trim();
        if (markdown.length < 20) throw new HttpError(400, '서비스 소개 Markdown 내용을 넣어 주세요.');
        if (markdown.length > MAX_MARKDOWN_CHARS) {
          throw new HttpError(413, `Markdown이 너무 길어요(${markdown.length.toLocaleString()}자). ${MAX_MARKDOWN_CHARS.toLocaleString()}자 이하로 줄여 주세요.`);
        }
        const url = parseHttpUrl(body.url).toString();
        const image = validateImage(body.image, { required: false });
        const projects = await getStore(env).readProjects();
        const result = await analyzeProject(
          { markdown, fileName: body.fileName, url, image, projects },
          { apiKey: env.ANTHROPIC_API_KEY }
        );
        return json(result);
      }

      case 'POST publish': {
        requireSession();
        const body = await readJson(request, MAX_BODY_CHARS);
        const project = normalizeProject(body.project || {});
        const image = validateImage(body.image);
        const result = await getStore(env).publish(project, image);
        return json(result);
      }

      default:
        throw new HttpError(404, '없는 주소예요.');
    }
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message, ...error.extra }, error.status);
    console.error('[admin] unexpected error', error);
    return json({ error: '서버에서 알 수 없는 오류가 났어요.' }, 500);
  }
}
