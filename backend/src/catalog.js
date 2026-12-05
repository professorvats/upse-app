import { quizzes } from './quizzes.js';

export const subjects = [
  { id: 'polity', title: 'Polity' },
  { id: 'geography', title: 'Geography' },
  { id: 'history', title: 'History' },
  { id: 'economy', title: 'Economy' },
  { id: 'environment', title: 'Environment' },
  { id: 'science', title: 'General Science' },
];

export const topics = [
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
  // Room snapshots created before topics were introduced still carry only the quiz ID and subject label.
  const topicId = quiz.topicId ?? quizzes.find(item => item.id === id)?.topicId;
  const topic = topics.find(item => item.id === topicId);
  const subject = subjects.find(item => item.id === topic?.subjectId);
  return {
    id,
    title,
    subject: subject?.title ?? quiz.subject,
    subjectId: subject?.id ?? null,
    topicId: topic?.id ?? null,
    questionCount: questions.length,
  };
}
