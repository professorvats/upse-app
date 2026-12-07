const counts = [10, 40, 80, 120];

export function QuestionCount({ value, onChange, disabled, publishedCount }: {
  value: number;
  onChange: (count: number) => void;
  disabled?: boolean;
  publishedCount?: number;
}) {
  return <label className="question-count">
    <span>Number of questions</span>
    <select value={value} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
      {publishedCount !== undefined && <option value={-1}>Published set</option>}
      <option value={0}>Random</option>
      {counts.map(count => <option key={count} value={count}>{count}</option>)}
    </select>
  </label>;
}
