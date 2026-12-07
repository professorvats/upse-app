import { quizzes } from './quizzes.js';

// The subjects and topics of the starter pack. They also give names to the earliest room snapshots.
export const subjects = [
  { id: 'polity', title: 'Polity' },
  { id: 'geography', title: 'Geography' },
  { id: 'history', title: 'History' },
  { id: 'economy', title: 'Economy' },
  { id: 'environment', title: 'Environment' },
  { id: 'science', title: 'General Science' },
  { id: 'school-maths', title: 'School maths' },
];

export const topics = [
  ...Array.from({length:7}, (_, i) => ({id: `class-${i+6}`, subjectId: 'school-maths', title: `Class ${i+6}`})),
  { id: 'constitution', subjectId: 'polity', title: 'Constitution' },
  { id: 'parliament', subjectId: 'polity', title: 'Parliament' },
  { id: 'physical-geography', subjectId: 'geography', title: 'Physical Geography' },
  { id: 'climate', subjectId: 'geography', title: 'Climate' },
  { id: 'national-movement', subjectId: 'history', title: 'National Movement' },
  { id: 'money-and-banking', subjectId: 'economy', title: 'Money and Banking' },
  { id: 'ecology', subjectId: 'environment', title: 'Ecology' },
  { id: 'human-biology', subjectId: 'science', title: 'Human Biology' },
];

export function quizSummary(quiz) {
  const { id, title, questions } = quiz;
  // Room snapshots carry their subject and topic. Snapshots created before topics were introduced
  // carry only the quiz ID and subject label, so those are resolved from the starter pack above.
  const topicId = quiz.topicId ?? quizzes.find(item => item.id === id)?.topicId ?? null;
  const subjectId = quiz.subjectId ?? topics.find(item => item.id === topicId)?.subjectId ?? null;
  return {
    id,
    title,
    subject: quiz.subject ?? subjects.find(item => item.id === subjectId)?.title,
    subjectId,
    topicId,
    questionCount: questions.length,
  };
}
