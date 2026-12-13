// 게시물 저장소
//  - local : 내 Mac에서 npm run dev 로 띄운 관리자 → 프로젝트 파일에 바로 저장
//  - github: 배포 사이트(Netlify)의 관리자 → GitHub 저장소에 커밋 → Netlify가 자동 재배포
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './http.js';
import { uniqueId } from './validate.js';

export const PROJECTS_PATH = 'src/data/projects.json';
export const IMAGES_DIR = 'public/images/projects';
const IMAGES_URL = '/images/projects';
const DEFAULT_REPO = 'johnhwang20221847/yeonseo-hub';

export function storeMode(env = process.env) {
  return env.ADMIN_RUNTIME === 'local' && env.PUBLISH_MODE !== 'github' ? 'local' : 'github';
}

function imageFileName(id, ext) {
  return `${id}-${Date.now().toString(36)}.${ext}`;
}

// 같은 링크는 두 번 올리지 않고, id는 겹치지 않게 정한 뒤 목록 맨 앞에 추가
function addProject(projects, project, image) {
  const normalized = (u) => u.replace(/\/+$/, '');
  if (projects.some((p) => normalized(p.url || '') === normalized(project.url))) {
    throw new HttpError(409, '이미 같은 링크로 올린 작업물이 있어요.');
  }
  const id = uniqueId(projects, project.id);
  const fileName = imageFileName(id, image.ext);
  const entry = { ...project, id, thumbnail: `${IMAGES_URL}/${fileName}` };
  return { entry, fileName, json: `${JSON.stringify([entry, ...projects], null, 2)}\n` };
}

function localStore(root) {
  const projectsFile = path.join(root, PROJECTS_PATH);
  async function readProjects() {
    try {
      return JSON.parse(await fs.readFile(projectsFile, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }
  return {
    mode: 'local',
    readProjects,
    async publish(project, image) {
      const { entry, fileName, json } = addProject(await readProjects(), project, image);
      await fs.mkdir(path.join(root, IMAGES_DIR), { recursive: true });
      await fs.writeFile(path.join(root, IMAGES_DIR, fileName), Buffer.from(image.data, 'base64'));
      await fs.writeFile(projectsFile, json);
      return { mode: 'local', project: entry };
    },
  };
}

function githubStore({ token, repo, branch }) {
  async function api(method, endpoint, body) {
    const response = await fetch(`https://api.github.com/repos/${repo}${endpoint}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'yeonseo-hub-admin',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(data?.message || `GitHub ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function readProjectsAt(ref) {
    try {
      const file = await api('GET', `/contents/${PROJECTS_PATH}?ref=${encodeURIComponent(ref)}`);
      return JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    } catch (error) {
      if (error.status === 404) return [];
      throw error;
    }
  }

  function explain(error) {
    if (error instanceof HttpError) return error;
    if (error.status === 401) return new HttpError(502, 'GitHub 토큰이 올바르지 않거나 만료됐어요. GITHUB_TOKEN을 확인해 주세요.');
    if (error.status === 403 || error.status === 404) {
      return new HttpError(502, `GitHub 저장소(${repo})에 쓸 권한이 없어요. 토큰의 Contents 읽기·쓰기 권한을 확인해 주세요.`);
    }
    if (error.name === 'TimeoutError') return new HttpError(504, 'GitHub 응답이 늦어요. 다시 시도해 주세요.');
    return new HttpError(502, `GitHub 저장에 실패했어요: ${error.message}`);
  }

  return {
    mode: 'github',
    async readProjects() {
      try {
        return await readProjectsAt(branch);
      } catch (error) {
        throw explain(error);
      }
    },
    // 이미지와 projects.json 을 커밋 하나로 올림 (그 사이 다른 커밋이 생기면 한 번 다시 시도)
    async publish(project, image) {
      try {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const ref = await api('GET', `/git/ref/heads/${branch}`);
          const headSha = ref.object.sha;
          const head = await api('GET', `/git/commits/${headSha}`);
          const { entry, fileName, json } = addProject(await readProjectsAt(headSha), project, image);
          const blob = await api('POST', '/git/blobs', { content: image.data, encoding: 'base64' });
          const tree = await api('POST', '/git/trees', {
            base_tree: head.tree.sha,
            tree: [
              { path: `${IMAGES_DIR}/${fileName}`, mode: '100644', type: 'blob', sha: blob.sha },
              { path: PROJECTS_PATH, mode: '100644', type: 'blob', content: json },
            ],
          });
          const commit = await api('POST', '/git/commits', {
            message: `Add project: ${entry.title}`,
            tree: tree.sha,
            parents: [headSha],
          });
          try {
            await api('PATCH', `/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
            return { mode: 'github', project: entry, commitUrl: commit.html_url };
          } catch (error) {
            if (error.status === 422 && attempt === 0) continue;
            throw error;
          }
        }
        throw new HttpError(409, '저장소가 동시에 바뀌어서 저장하지 못했어요. 다시 시도해 주세요.');
      } catch (error) {
        throw explain(error);
      }
    },
  };
}

export function getStore(env = process.env) {
  if (storeMode(env) === 'local') return localStore(env.ADMIN_PROJECT_ROOT || process.cwd());
  if (!env.GITHUB_TOKEN) {
    throw new HttpError(500, '배포 사이트에서 게시하려면 Netlify 환경변수 GITHUB_TOKEN이 필요해요.');
  }
  return githubStore({ token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO || DEFAULT_REPO, branch: env.GITHUB_BRANCH || 'main' });
}
