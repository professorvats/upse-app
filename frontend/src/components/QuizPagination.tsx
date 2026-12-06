export function QuizPagination({ page, pages, onChange }: {
  page: number; pages: number; onChange: (page: number) => void;
}) {
  if (page > 0 && page >= pages) return <nav className="quiz-pager" aria-label="Quiz pages">
    <button type="button" className="btn btn--secondary btn--sm" onClick={() => onChange(0)}>Back to first page</button>
  </nav>;
  if (pages < 2) return null;
  return <nav className="quiz-pager" aria-label="Quiz pages">
    <button type="button" className="btn btn--secondary btn--sm" disabled={!page} onClick={() => onChange(page - 1)}>Previous</button>
    <span className="small" aria-live="polite">{page + 1} of {pages}</span>
    <button type="button" className="btn btn--secondary btn--sm" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>Next</button>
  </nav>;
}
