import React from 'react';

function ArrowIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 17L17 7M9 7h8v8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// 메인 사이트와 관리자 페이지 미리보기가 함께 쓰는 Behance 스타일 카드
export default function ProjectCard({ project }) {
  const { title, url, thumbnail, thumbBg, fit, category, description, year, featured } = project;
  return (
    <a className="card" href={url} target="_blank" rel="noopener noreferrer">
      <div className="card-thumb" style={{ background: thumbBg || '#eee' }}>
        {thumbnail ? (
          <img src={thumbnail} alt={title} loading="lazy" className={`fit-${fit || 'contain'}`} />
        ) : (
          <span className="card-thumb-placeholder">{(title || '?').slice(0, 1)}</span>
        )}
        {featured && <span className="badge">추천</span>}
        <div className="card-overlay">
          <span className="card-overlay-title">{title}</span>
          <span className="card-overlay-cta">
            프로젝트 보기 <ArrowIcon />
          </span>
        </div>
      </div>
      <div className="card-info">
        <div className="card-row">
          <h3 className="card-title">{title}</h3>
          {category && <span className="card-chip">{category}</span>}
        </div>
        <p className="card-sub">
          {description}
          {year ? <span className="card-year"> · {year}</span> : null}
        </p>
      </div>
    </a>
  );
}
