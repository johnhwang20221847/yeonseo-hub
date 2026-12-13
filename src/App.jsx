import React, { useMemo, useState } from 'react';
import projects from './data/projects.json';
import { profile } from './data/site.js';
import ProjectCard from './components/ProjectCard.jsx';

const SORTS = [
  { value: 'recommended', label: '추천순' },
  { value: 'latest', label: '최신순' },
  { value: 'name', label: '이름순' },
];

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="7" r="2" stroke="currentColor" strokeWidth="2" />
      <circle cx="10" cy="17" r="2" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export default function App() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('전체');
  const [sort, setSort] = useState('recommended');
  const [showFilters, setShowFilters] = useState(true);

  const categories = useMemo(
    () => ['전체', ...Array.from(new Set(projects.map((p) => p.category).filter(Boolean)))],
    []
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = projects.filter((p) => {
      if (category !== '전체' && p.category !== category) return false;
      if (!q) return true;
      const haystack = [p.title, p.description, p.category, ...(p.tags || [])]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
    if (sort === 'name') list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    if (sort === 'latest') {
      // 작업 연도가 최근인 순서, 연도가 같으면 아카이브에 나중에 추가한 순서
      list = [...list].sort(
        (a, b) => (b.year || 0) - (a.year || 0) || String(b.addedAt || '').localeCompare(String(a.addedAt || ''))
      );
    }
    return list;
  }, [query, category, sort]);

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="logo" href="/">
            {profile.name.split(' ')[0]}
            <span>.</span>
          </a>
          <nav className="nav">
            <a className="nav-link active" href="/">작업물</a>
          </nav>
          <div className="topbar-right">
            <span className="count-pill">
              {projects.length} {projects.length === 1 ? 'Project' : 'Projects'}
            </span>
          </div>
        </div>
      </header>

      <section className="toolbar">
        <div className="toolbar-inner">
          <button
            type="button"
            className={`btn-ghost ${showFilters ? 'on' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
          >
            <FilterIcon /> 필터
          </button>

          <label className="search">
            <SearchIcon />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="작업물, 키워드 검색"
              aria-label="작업물 검색"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="검색어 지우기">
                ✕
              </button>
            )}
          </label>

          <label className="sort">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="정렬">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        {showFilters && (
          <div className="chips">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${category === c ? 'active' : ''}`}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </section>

      <main className="grid-wrap">
        {visible.length > 0 ? (
          <div className="grid">
            {visible.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <p>‘{query}’에 해당하는 작업물이 없습니다.</p>
            <button type="button" className="btn-ghost" onClick={() => { setQuery(''); setCategory('전체'); }}>
              전체 보기
            </button>
          </div>
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>© {new Date().getFullYear()} {profile.name}</span>
          <span className="footer-sep" />
          <span>Design Archive</span>
        </div>
      </footer>
    </div>
  );
}
