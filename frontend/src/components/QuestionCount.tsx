const counts = [10, 40, 80, 120];

export function QuestionCount({ value, onChange, disabled }: {
  value: number;
  onChange: (count: number) => void;
  disabled?: boolean;
}) {
  return <label className="question-count">
    <span>Number of questions</span>
    <select value={value} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
      <option value={0}>Random</option>
      {counts.map(count => <option key={count} value={count}>{count}</option>)}
    </select>
  </label>;
}
