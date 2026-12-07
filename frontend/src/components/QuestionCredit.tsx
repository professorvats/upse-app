import type { QuestionSource } from '../api';

export function QuestionCredit({ source, linkToSource = false }: { source?: QuestionSource; linkToSource?: boolean }) {
  if (!source) return null;
  return <p className="small">
    {linkToSource && source.url?.startsWith('https://')
      ? <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
      : source.title}
    {' · '}{source.publisher}{' · '}
    {source.licenseUrl?.startsWith('https://')
      ? <a href={source.licenseUrl} target="_blank" rel="noreferrer">{source.license}</a>
      : source.license}
  </p>;
}
