import type { QuizSummary } from '../api';
import { Dropdown } from './Dropdown';

export function QuizPicker({ catalog, value, disabled, onChange }: {
  catalog: QuizSummary[]; value: string; disabled: boolean; onChange: (id: string) => void;
}) {
  return <div className="field">
    <label htmlFor="room-quiz">Quiz</label>
    <Dropdown id="room-quiz" label="Quiz" value={value} placeholder="Choose a quiz" disabled={disabled}
      options={catalog.map(q => ({ value: q.id, label: q.title, group: q.subject }))} onChange={onChange} />
  </div>;
}
