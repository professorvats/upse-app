import { useId } from 'react';
import { Dropdown } from './Dropdown';

export function QuestionCount({ value, onChange, disabled, publishedCount, available }: {
  value: number;
  onChange: (count: number) => void;
  disabled?: boolean;
  publishedCount?: number;
  available?: number;
}) {
  const id = useId();
  const max = available === undefined ? undefined : Math.min(120, available);
  const counts = max === undefined ? [] : [3, 5, 10, 20, 40, 80, max].filter(count => count > 0 && count <= max);
  const choices = [...new Set([...counts, ...(value > 0 && max !== undefined && value <= max ? [value] : [])])].sort((a, b) => a - b);
  return <div className="field">
    <label htmlFor={id}>Questions</label>
    <Dropdown id={id} label="Questions" value={String(value)} disabled={disabled}
      onChange={next => onChange(Number(next))}
      options={[
        { value: '0', label: 'Random' },
        ...choices.map(count => ({ value: String(count), label: String(count) })),
        ...(publishedCount === undefined ? [] : [{ value: '-1', label: 'Published set' }]),
      ]} />
  </div>;
}
