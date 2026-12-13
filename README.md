# yeonseo-hub · Design Archive

[yeonseohwang.xyz](https://yeonseohwang.xyz) 에 배포되는 디자인 작업물 아카이브입니다.
Behance처럼 작업물이 카드로 보이고, 카드를 누르면 각 작업 페이지가 새 탭으로 열립니다.

관리자 페이지(`/admin`)에서 **대표 이미지 + 서비스 소개 Markdown + 작업 페이지 링크**를 넣으면
AI(Claude)가 제목·카테고리·짧은 소개·태그를 자동으로 작성하고, 확인 후 바로 게시할 수 있습니다.

---

## 폴더 구조

| 경로 | 내용 |
|---|---|
| `src/App.jsx` | 메인 사이트 (카드 그리드, 검색, 카테고리 필터, 정렬) |
| `src/components/ProjectCard.jsx` | 카드 하나 (메인 사이트와 관리자 미리보기가 함께 씀) |
| `src/data/projects.json` | **작업물 목록** — 관리자 페이지가 여기에 추가합니다 |
| `src/data/categories.js` | 새 카테고리를 만들 때 쓰는 기본 분류 목록 |
| `src/admin/` | 관리자 페이지 화면 |
| `server/` | 관리자 API (로그인, AI 자동 작성, 게시) |
| `netlify/functions/admin-api.mjs` | 배포 사이트에서 관리자 API를 실행하는 Netlify 함수 |
| `scripts/admin-setup.mjs` | 관리자 이메일·비밀번호 설정 도구 |

---

## 1. 내 Mac에서 실행하기

```bash
npm install
npm run dev
```

- 메인 사이트: http://localhost:5173
- 관리자 페이지: http://localhost:5173/admin

### 관리자 계정 만들기 (처음 한 번)

```bash
npm run admin:setup
```

직접 정한 **이메일**과 **비밀번호(10자 이상)** 를 입력하면 `.env.local` 에 저장됩니다.
비밀번호 원문은 저장하지 않고 scrypt 해시만 저장합니다. 개발 서버가 켜져 있으면 관리자 페이지를 새로고침하면 바로 적용돼요.
비밀번호를 바꾸려면 같은 명령을 다시 실행하면 되고, 그러면 기존 로그인은 모두 풀립니다.

### AI 자동 작성용 Claude 인증

둘 중 하나만 하면 됩니다.

1. 터미널에서 `ant auth login` (Claude Console 계정으로 브라우저 로그인, API 키 필요 없음)
2. 또는 Claude Console에서 API 키를 만들어 `.env.local` 에 `ANTHROPIC_API_KEY=...` 추가 (배포 사이트용 키와 다른 키를 쓰세요)

> 로컬 관리자 페이지는 **로컬 모드**로 동작합니다. 게시하면 `src/data/projects.json` 과
> `public/images/projects/` 에 바로 저장되고, 메인 사이트에서 확인한 뒤 GitHub에 커밋·푸시하면 배포됩니다.

---

## 2. 배포 사이트(Netlify)에서 쓰기

배포 사이트의 관리자 페이지(`https://yeonseohwang.xyz/admin`)는 **배포 모드**로 동작합니다.
게시하면 이미지와 `projects.json` 을 GitHub 저장소에 커밋 하나로 올리고, Netlify가 자동으로 다시 배포합니다(1~2분).
그러려면 Netlify 사이트가 이 GitHub 저장소에 연결돼 있어 푸시하면 자동으로 배포되는 상태여야 합니다
(파일을 끌어다 놓는 수동 배포로는 관리자 API 함수가 올라가지 않아요).

> 배포 사이트에서 게시하면 GitHub에 커밋이 생기므로, 그 뒤 내 Mac에서 작업할 때는 먼저 `git pull` 로 받아 오세요.

Netlify → **Project configuration → Environment variables** 에 아래 값을 넣어 주세요.
값을 바꾼 뒤에는 **Deploys → Trigger deploy** 로 다시 배포해야 적용됩니다.
(`netlify.toml` 에 적은 환경변수는 함수에서 읽히지 않으니 꼭 Netlify 화면에서 넣어 주세요.)

안전하게 넣는 법
- **Deploy contexts는 Production만**: 저장소가 공개라서, 다른 사람이 보낸 PR의 미리보기 배포에는 비밀값이 가지 않게 합니다.
- **Scopes는 Functions만** (요금제에 따라 이 선택지가 없을 수 있어요): 빌드 중에 실행되는 npm 패키지 코드가 비밀값을 읽지 못하게 합니다.
- `ADMIN_EMAIL` 을 뺀 나머지는 **Contains secret values** 를 켜 주세요. 저장 뒤에는 값이 화면에 다시 보이지 않고,
  코드나 빌드 결과에 그 값이 섞이면 Netlify가 배포를 멈춥니다. (한 번 켜면 끌 수 없어요)
- `ADMIN_SESSION_SECRET` 은 내 Mac(`.env.local`)과 다른 값을 쓰면 더 안전합니다.
  `openssl rand -base64 48 | tr -d '\n' | pbcopy` 로 새 값을 클립보드에 복사해 넣으세요.

| 이름 | 값 |
|---|---|
| `ADMIN_EMAIL` | `npm run admin:setup` 이 마지막에 보여 주는 값 |
| `ADMIN_PASSWORD_HASH` | 〃 |
| `ADMIN_SESSION_SECRET` | 〃 |
| `ANTHROPIC_API_KEY` | Claude Console에서 이 사이트 전용 워크스페이스에 만든 API 키 (아래 참고) |
| `GITHUB_TOKEN` | 아래에서 만든 GitHub 토큰 |
| `GITHUB_REPO` | (선택) 기본값 `johnhwang20221847/yeonseo-hub` |
| `GITHUB_BRANCH` | (선택) 기본값 `main` |

**GitHub 토큰 만들기**: GitHub → Settings → Developer settings → Personal access tokens →
**Fine-grained tokens** → Generate new token →
Repository access: *Only select repositories* 에서 `yeonseo-hub` 만 선택 →
Expiration: 90일 → Permissions: **Contents: Read and write** → 생성. 만료되면 새로 만들어 바꿔 주세요.

**Claude API 키 만들기**: Claude Console(platform.claude.com) → Settings → **Workspaces** → Create workspace (예: `yeonseo-hub`) →
**Spend limits** 화면의 Workspace limits에서 이 워크스페이스의 월 한도(예: 10달러)를 정함 →
**API keys** → Create key → Scope를 이 워크스페이스로 정하고 만료일을 골라 생성.
키는 Netlify에만 넣고 메모·채팅·파일 등 다른 곳에는 저장하지 마세요.

---

## 3. 관리자 페이지 사용법

1. `/admin` 에서 관리자 이메일·비밀번호로 로그인 (12시간 유지)
2. **자료 넣기** — 대표 이미지, 서비스 소개 `.md` 파일(또는 붙여넣기), 작업 페이지 링크
3. **AI로 자동 작성** — 10~30초 뒤 제목·짧은 소개·카테고리·태그·연도가 채워집니다.
   AI가 확인이 필요하다고 본 점(예: 자료에 연도가 없음)은 노란 상자에 표시됩니다.
   AI 없이 쓰고 싶으면 **직접 입력**을 누르세요.
4. **내용 확인·수정** — 오른쪽 카드 미리보기를 보며 고치고 **게시하기**

### 서비스 소개 Markdown에 쓰면 좋은 내용

서비스 이름(한글·영문), 무엇을 하는 서비스인지, 누구를 위한 것인지, 핵심 기능, 작업 연도, 맡은 역할.
AI는 Markdown을 가장 중요한 자료로 쓰고, 작업 페이지 내용과 대표 이미지는 보조로 참고합니다.

### 카테고리는 이렇게 정해집니다

- 카테고리는 주제가 아니라 **디자인 분야**(결과물의 종류)입니다.
- 이미 있는 카테고리 중 맞는 것이 있으면 **반드시 그 이름 그대로** 씁니다 (분류가 흩어지지 않게).
- 맞는 것이 없을 때만 새 카테고리를 만들고, `src/data/categories.js` 의 기본 분류
  (UX/UI, Web Design, Branding, Graphic Design, Editorial, Typography, Illustration, Packaging, Motion, 3D, Product Design, Photography)에서 고릅니다.
- 새 카테고리면 관리자 화면에 **새 카테고리** 표시와 분류 이유가 함께 나옵니다.
- 메인 사이트의 카테고리 필터 칩은 작업물 목록에서 자동으로 만들어집니다.

---

## `projects.json` 필드

| 필드 | 설명 |
|---|---|
| `id` | 영문 식별자 (겹치면 자동으로 `-2` 가 붙음) |
| `title` | 카드 제목 |
| `url` | 카드를 누르면 열리는 작업 페이지 |
| `thumbnail` | 썸네일 이미지 (`/images/...` 또는 `https://...`) |
| `thumbBg` | 썸네일 뒤 배경색 |
| `fit` | `cover`(꽉 채우기) · `contain`(전체 보이기) · `icon`(아이콘 타일) |
| `category` | 카테고리 |
| `tags` | 검색용 키워드 |
| `description` | 카드 아래 한 줄 소개 |
| `year` | (선택) 작업 연도 — 최신순 정렬에 사용 |
| `featured` | (선택) `true` 면 ‘추천’ 배지 |
| `addedAt` | 아카이브에 추가한 날짜 |

손으로 고쳐도 됩니다. 목록 순서가 곧 ‘추천순’ 정렬 순서이고, 새 게시물은 맨 앞에 추가됩니다.

---

## AI 기능 메모

- 모델: Claude Opus 5.5 (`claude-opus-5-5`), 구조화 출력으로 항상 정해진 형식의 결과를 받습니다.
- Claude가 드물게 요청을 거절하면 서버에서 대체 모델로 자동 재시도하도록 설정돼 있습니다(`fallbacks: "default"`).
- 비용은 자료 길이에 따라 다르며, 보통 1회에 입력 3천~8천 토큰, 출력 1천~3천 토큰 정도로 약 0.03~0.09달러로 추정됩니다.
- Netlify 함수는 60초 안에 끝나야 해서, AI 응답이 48초를 넘기면 오류를 보여 주고 다시 시도하게 합니다.

## 보안 메모

- `.env.local` 에는 비밀값이 들어 있으므로 **커밋하지 마세요** (`.gitignore` 에 포함됨).
- 로그인 쿠키는 HttpOnly · SameSite=Strict · (배포 시) Secure 로 설정되고, 다른 사이트에서 보낸 요청은 거절합니다.
- 비밀번호가 틀리면 응답을 일부러 늦춰 무작위 대입을 어렵게 합니다. 비밀번호는 길고 다른 곳에서 쓰지 않는 것으로 정해 주세요.
- 관리자 페이지는 검색엔진에 노출되지 않도록 `noindex` 처리돼 있습니다.
- 관리자 API는 같은 IP에서 1분에 20번까지만 받습니다(Netlify 속도 제한). 넘으면 잠시 429로 막힙니다.
- 관리자 페이지는 다른 사이트 안에 끼워 넣을 수 없고(클릭재킹 방지), 이 사이트·글꼴 CDN 밖의 스크립트와 외부 연결은 막힙니다(CSP).
- AI가 읽는 작업 페이지 주소는 공개 인터넷 주소만 허용합니다(내 컴퓨터·내부망 주소 차단). Markdown은 10만 자까지 받습니다.
- Claude API 키와 GitHub 토큰은 서버 함수 안에서만 쓰이고 브라우저로 보내지 않습니다.

### 키가 새어 나갔다고 의심되면

1. **Claude API 키**: Console → API keys에서 그 키를 Delete(급하면 Disable)하고, 새 키를 만들어 Netlify 값을 바꿉니다.
2. **GitHub 토큰**: GitHub → Fine-grained tokens에서 Revoke하고 새로 만들어 바꿉니다. 저장소에 모르는 커밋이 없는지 확인하세요.
3. **관리자 비밀번호·세션 비밀값**: `npm run admin:setup` 으로 바꾸고 Netlify 값도 바꿉니다. 기존 로그인은 모두 풀립니다.
4. Netlify에서 **Trigger deploy** 로 다시 배포합니다. 이상한 배포가 있었다면 Deploys에서 이전 배포를 골라 **Publish deploy** 로 되돌립니다.
