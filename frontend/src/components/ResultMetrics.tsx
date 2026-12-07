import type { HistoryEntry } from '../rooms';
import './resultMetrics.css';

export function ResultMetrics({ score, total, accuracy, placement, answered }: {
  score: number;
  total: number;
  accuracy?: number | null;
  placement?: HistoryEntry['placement'];
  answered?: number;
}) {
  const percent = accuracy ?? (total ? Math.round(100 * score / total) : null);
  const tone = percent === null ? 'neutral' : percent >= 75 ? 'strong' : percent >= 50 ? 'steady' : 'building';

  return <div className="result-metrics" role="group" aria-label="Quiz result">
    <span className="result-correct"><strong>{score}/{total}</strong> correct</span>
    {percent !== null && <span className="result-accuracy" data-tone={tone}>
      <span className="accuracy-track" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
      <strong>{percent}%</strong> accuracy
    </span>}
    {answered !== undefined && answered < total && <span>{total - answered} unanswered</span>}
    {placement && <span className="result-place"><strong>#{placement.rank}</strong> of {placement.total} finishers</span>}
  </div>;
}
