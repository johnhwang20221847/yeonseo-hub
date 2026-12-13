import React, { useEffect, useRef, useState } from 'react';
import ProjectCard from '../components/ProjectCard.jsx';
import { BASE_CATEGORIES } from '../data/categories.js';
import projects from '../data/projects.json';
import { api } from './api.js';
import { prepareImage } from './image.js';

const EXISTING_CATEGORIES = [...new Set(projects.map((p) => p.category).filter(Boolean))];
const CATEGORY_OPTIONS = [...new Set([...EXISTING_CATEGORIES, ...BASE_CATEGORIES])];
const FITS = [
  { value: 'cover', label: '꽉 채우기' },
  { value: 'contain', label: '전체 보이기' },
  { value: 'icon', label: '아이콘 타일' },
];
const MD_MAX = 100_000;

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function emptyDraft(image, url) {
  return {
    title: '',
    slug: '',
    category: '',
    description: '',
    tagsText: '',
    year: '',
    featured: false,
    fit: image?.suggestedFit || 'cover',
    thumbBg: image?.thumbBg || '#efefef',
    url,
  };
}

function useElapsedSeconds(active) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    setSeconds(0);
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [active]);
  return seconds;
}

function DropZone({ accept, onFile, children, className = '' }) {
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);
  const open = () => inputRef.current?.click();
  return (
    <div
      className={`dropzone ${over ? 'over' : ''} ${className}`}
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFile(e.dataTransfer.files?.[0]);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {children}
    </div>
  );
}

function LoginScreen({ configured, onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api.login(email, password));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <a className="logo" href="/">
          Yeonseo<span>.</span>
        </a>
        <h1>관리자 로그인</h1>
        <p className="muted">직접 정한 관리자 이메일과 비밀번호로 들어가요.</p>
        {configured === false && (
          <div className="notice warn">
            관리자 계정이 아직 없어요. 터미널에서 <code>npm run admin:setup</code>을 실행해 이메일과 비밀번호를 정해 주세요.
            배포 사이트라면 Netlify 환경변수를 설정해야 해요.
          </div>
        )}
        <label className="field">
          <span>이메일</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field">
          <span>비밀번호</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <div className="notice error">{error}</div>}
        <button className="btn btn-dark btn-block" disabled={busy}>
          {busy ? '확인하는 중…' : '로그인'}
        </button>
      </form>
    </div>
  );
}

function Composer({ session, onSessionEnd }) {
  const [image, setImage] = useState(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [md, setMd] = useState({ name: '', text: '' });
  const [url, setUrl] = useState('');
  const [draft, setDraft] = useState(null);
  const [ai, setAi] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | analyzing | publishing | done
  const [error, setError] = useState(null); // { message, at: 'input' | 'publish' } — 오류가 난 곳 바로 아래에 보여 줌
  const [result, setResult] = useState(null);
  const elapsed = useElapsedSeconds(phase === 'analyzing');

  const mdTooLong = md.text.length > MD_MAX;
  const canAnalyze = phase === 'idle' && !imageBusy && md.text.trim().length >= 20 && !mdTooLong && isHttpUrl(url);
  const canPublish =
    phase === 'idle' && !imageBusy && image && draft && draft.title.trim() && draft.category.trim() && isHttpUrl(draft.url);
  const categoryIsNew =
    draft && draft.category.trim() && !EXISTING_CATEGORIES.some((c) => c.toLowerCase() === draft.category.trim().toLowerCase());

  const showError = (message, at = 'input') => setError({ message, at });

  function fail(err, at) {
    if (err.status === 401) onSessionEnd();
    else showError(err.message, at);
  }

  async function chooseImage(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showError('이미지 파일(JPG, PNG, WebP, GIF)을 골라 주세요.');
      return;
    }
    setImageBusy(true);
    setError(null);
    try {
      const prepared = await prepareImage(file);
      setImage((old) => {
        if (old) URL.revokeObjectURL(old.previewUrl);
        return prepared;
      });
      setDraft((d) => d && { ...d, thumbBg: prepared.thumbBg, fit: prepared.suggestedFit });
    } catch {
      showError('이미지를 읽지 못했어요. 다른 파일로 시도해 주세요.');
    } finally {
      setImageBusy(false);
    }
  }

  async function chooseMarkdown(file) {
    if (!file) return;
    try {
      setMd({ name: file.name, text: await file.text() });
      setError(null);
    } catch {
      showError('Markdown 파일을 읽지 못했어요.');
    }
  }

  async function analyze() {
    setPhase('analyzing');
    setError(null);
    try {
      const res = await api.analyze({
        markdown: md.text,
        fileName: md.name,
        url,
        image: image ? { data: image.data, mediaType: image.mediaType } : null,
      });
      setDraft({
        ...emptyDraft(image, url),
        ...res.draft,
        tagsText: res.draft.tags.join(', '),
        year: res.draft.year ?? '',
      });
      setAi(res);
    } catch (err) {
      fail(err, 'input');
    } finally {
      setPhase('idle');
    }
  }

  function writeManually() {
    setDraft((d) => d || emptyDraft(image, url));
    setAi(null);
    setError(null);
  }

  async function publish() {
    setPhase('publishing');
    setError(null);
    try {
      const res = await api.publish({
        project: {
          ...draft,
          tags: draft.tagsText.split(','),
          year: draft.year === '' ? undefined : Number(draft.year),
        },
        image: { data: image.data, mediaType: image.mediaType },
      });
      setResult(res);
      setPhase('done');
    } catch (err) {
      setPhase('idle');
      fail(err, 'publish');
    }
  }

  function reset() {
    if (image) URL.revokeObjectURL(image.previewUrl);
    setImage(null);
    setMd({ name: '', text: '' });
    setUrl('');
    setDraft(null);
    setAi(null);
    setResult(null);
    setError(null);
    setPhase('idle');
  }

  const update = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setDraft((d) => ({ ...d, [key]: value }));
  };

  if (phase === 'done' && result) {
    const shown = { ...result.project, thumbnail: image?.previewUrl || result.project.thumbnail };
    return (
      <main className="admin-main single">
        <section className="panel done-panel">
          <p className="eyebrow">게시 완료</p>
          <h2>{result.project.title}</h2>
          {result.mode === 'local' ? (
            <p className="muted">
              프로젝트 파일(<code>src/data/projects.json</code>, <code>public/images/projects/</code>)에 저장했어요. 메인 사이트에서
              확인한 뒤 GitHub에 커밋·푸시하면 배포 사이트에도 올라가요.
            </p>
          ) : (
            <p className="muted">
              GitHub에 커밋했어요. Netlify가 자동으로 다시 배포하면 1~2분 뒤 사이트에 보여요.{' '}
              {result.commitUrl && (
                <a href={result.commitUrl} target="_blank" rel="noopener noreferrer">
                  커밋 보기 ↗
                </a>
              )}
            </p>
          )}
          <div className="done-card">
            <ProjectCard project={shown} />
          </div>
          <div className="actions">
            <a className="btn btn-ghost" href="/" target="_blank" rel="noopener noreferrer">
              메인 사이트 보기
            </a>
            <button type="button" className="btn btn-dark" onClick={reset}>
              새 작업물 올리기
            </button>
          </div>
        </section>
      </main>
    );
  }

  const preview = draft && {
    id: 'preview',
    title: draft.title || '제목',
    url: isHttpUrl(draft.url) ? draft.url : '#',
    thumbnail: image?.previewUrl,
    thumbBg: draft.thumbBg,
    fit: draft.fit,
    category: draft.category,
    description: draft.description || '짧은 소개가 여기에 보여요',
    year: Number(draft.year) || undefined,
    featured: draft.featured,
  };

  return (
    <main className="admin-main">
      <div className="admin-col">
        <section className="panel">
          <h2>
            <span className="step">1</span> 자료 넣기
          </h2>

          <div className="field">
            <span>대표 이미지</span>
            <DropZone accept="image/png,image/jpeg,image/webp,image/gif" onFile={chooseImage} className="image-drop">
              {image ? (
                <div className="image-picked">
                  <img src={image.previewUrl} alt="" />
                  <div>
                    <b>{image.name}</b>
                    <small>
                      {image.width}×{image.height} · {Math.round(image.bytes / 1024)}KB · 눌러서 바꾸기
                    </small>
                  </div>
                </div>
              ) : (
                <div className="drop-hint">
                  <b>{imageBusy ? '이미지 준비 중…' : '이미지를 끌어다 놓거나 눌러서 고르세요'}</b>
                  <small>JPG · PNG · WebP · GIF, 긴 변 1600px로 줄여 WebP로 저장해요</small>
                </div>
              )}
            </DropZone>
          </div>

          <div className="field">
            <span>서비스 소개 Markdown</span>
            <DropZone accept=".md,.markdown,.txt,text/markdown,text/plain" onFile={chooseMarkdown} className="md-drop">
              <div className="drop-hint inline">
                <b>{md.name ? `📄 ${md.name}` : '.md 파일을 끌어다 놓거나 눌러서 고르세요'}</b>
                <small>{md.name ? '눌러서 다른 파일로 바꾸기' : '아래에 직접 붙여 넣어도 돼요'}</small>
              </div>
            </DropZone>
            <textarea
              className="md-text"
              rows={8}
              value={md.text}
              onChange={(e) => setMd((m) => ({ ...m, text: e.target.value }))}
              placeholder={'# 서비스 이름\n\n어떤 서비스인지, 누구를 위한 것인지, 핵심 기능, 작업 연도, 맡은 역할 등을 적어 주세요.'}
            />
            <small className={`counter ${mdTooLong ? 'over' : ''}`}>
              {md.text.length.toLocaleString()}자{mdTooLong ? ` · ${MD_MAX.toLocaleString()}자 이하로 줄여 주세요` : ''}
            </small>
          </div>

          <label className="field">
            <span>작업 페이지 링크</span>
            <input
              type="url"
              inputMode="url"
              placeholder="https://"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setDraft((d) => d && { ...d, url: e.target.value });
              }}
            />
          </label>

          <div className="actions">
            <button type="button" className="btn btn-blue" onClick={analyze} disabled={!canAnalyze}>
              {phase === 'analyzing' ? `AI가 읽는 중… ${elapsed}초` : draft && ai ? 'AI로 다시 작성' : 'AI로 자동 작성'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={writeManually} disabled={phase !== 'idle'}>
              직접 입력
            </button>
          </div>
          {phase === 'analyzing' && (
            <p className="hint">Markdown, 작업 페이지, 대표 이미지를 함께 읽고 있어요. 보통 10~30초 걸려요.</p>
          )}
          {!canAnalyze && phase === 'idle' && !draft && (
            <p className="hint">Markdown 내용(20자 이상)과 작업 페이지 링크를 넣으면 AI 자동 작성을 쓸 수 있어요.</p>
          )}
          {error?.at === 'input' && <div className="notice error">{error.message}</div>}
        </section>

        {draft && (
          <section className="panel">
            <h2>
              <span className="step">2</span> 내용 확인·수정
            </h2>
            {ai && (
              <p className="hint">
                AI가 작성했어요 ({ai.model}).{' '}
                {ai.page?.ok ? '작업 페이지 내용도 참고했어요.' : `작업 페이지는 읽지 못했어요: ${ai.page?.reason}`}
              </p>
            )}
            {ai?.reviewNotes?.length > 0 && (
              <div className="notice warn">
                <b>게시 전에 확인해 주세요</b>
                <ul>
                  {ai.reviewNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            <label className="field">
              <span>제목</span>
              <input value={draft.title} onChange={update('title')} maxLength={80} />
            </label>

            <label className="field">
              <span>
                짧은 소개 <em className="counter">{draft.description.length}/120</em>
              </span>
              <input value={draft.description} onChange={update('description')} maxLength={120} />
            </label>

            <div className="field-row">
              <label className="field">
                <span>
                  카테고리 {categoryIsNew && <em className="tag-new">새 카테고리</em>}
                </span>
                <input value={draft.category} onChange={update('category')} list="category-options" maxLength={40} />
                <datalist id="category-options">
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label className="field narrow">
                <span>연도</span>
                <input type="number" inputMode="numeric" value={draft.year} onChange={update('year')} placeholder="없음" />
              </label>
            </div>
            {ai?.categoryReason && <p className="hint reason">분류 이유: {ai.categoryReason}</p>}

            <label className="field">
              <span>태그 (쉼표로 구분)</span>
              <input value={draft.tagsText} onChange={update('tagsText')} placeholder="모바일 앱, 시니어, AI 챗봇" />
            </label>

            <div className="field-row">
              <label className="field">
                <span>주소용 이름 (영문)</span>
                <input value={draft.slug} onChange={update('slug')} placeholder="masil" />
              </label>
              <label className="field narrow">
                <span>배경색</span>
                <input type="color" value={draft.thumbBg} onChange={update('thumbBg')} />
              </label>
            </div>

            <div className="field">
              <span>썸네일 맞춤</span>
              <div className="segmented">
                {FITS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    className={draft.fit === f.value ? 'on' : ''}
                    onClick={() => setDraft((d) => ({ ...d, fit: f.value }))}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="check">
              <input type="checkbox" checked={draft.featured} onChange={update('featured')} />
              카드에 ‘추천’ 배지 달기
            </label>
          </section>
        )}
      </div>

      <aside className="admin-side">
        <section className="panel sticky">
          <h2>
            <span className="step">3</span> 미리보기·게시
          </h2>
          {preview ? (
            <div className="preview-card">
              <ProjectCard project={preview} />
            </div>
          ) : (
            <div className="preview-empty">자료를 넣고 ‘AI로 자동 작성’을 누르면 여기에 카드가 미리 보여요.</div>
          )}
          {draft && !image && <p className="hint">게시하려면 대표 이미지를 넣어 주세요.</p>}
          <button type="button" className="btn btn-dark btn-block" onClick={publish} disabled={!canPublish}>
            {phase === 'publishing' ? '게시하는 중…' : '게시하기'}
          </button>
          <p className="hint">
            {session.mode === 'local'
              ? '로컬 모드: 프로젝트 파일에 바로 저장해요. 확인 후 커밋·푸시하면 배포돼요.'
              : '배포 모드: GitHub 저장소에 커밋하고, Netlify가 1~2분 뒤 사이트에 반영해요.'}
          </p>
          {error?.at === 'publish' && <div className="notice error">{error.message}</div>}
        </section>
      </aside>
    </main>
  );
}

export default function AdminApp() {
  const [session, setSession] = useState({ status: 'loading' });

  useEffect(() => {
    api
      .session()
      .then((s) => setSession({ ...s, status: s.authenticated ? 'in' : 'out' }))
      .catch((err) => setSession({ status: 'out', error: err.message }));
  }, []);

  async function logout() {
    await api.logout().catch(() => {});
    setSession({ status: 'out', configured: true });
  }

  if (session.status === 'loading') return <div className="admin-loading">불러오는 중…</div>;
  if (session.status !== 'in') {
    return (
      <>
        {session.error && <div className="notice error top">{session.error}</div>}
        <LoginScreen configured={session.configured} onLogin={(s) => setSession({ ...s, status: 'in' })} />
      </>
    );
  }

  return (
    <div className="admin">
      <header className="admin-top">
        <a className="logo" href="/">
          Yeonseo<span>.</span>
        </a>
        <span className="admin-label">관리자</span>
        <span className={`mode-pill ${session.mode}`}>{session.mode === 'local' ? '로컬 모드' : '배포 모드'}</span>
        <div className="admin-top-right">
          <span className="muted small">{session.email}</span>
          <a className="btn btn-ghost btn-sm" href="/" target="_blank" rel="noopener noreferrer">
            사이트 보기
          </a>
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
            로그아웃
          </button>
        </div>
      </header>
      <Composer session={session} onSessionEnd={() => setSession({ status: 'out', configured: true })} />
    </div>
  );
}
