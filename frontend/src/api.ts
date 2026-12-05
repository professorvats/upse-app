// Client for the quiz API described in docs/quiz-api.md.

export const API_BASE: string =
  import.meta.env.VITE_API_BASE ?? 'https://upsc-prep.2.24.61.239.nip.io/api/v1';

export type Mode = 'solo' | 'multiplayer';
export type Status = 'lobby' | 'active' | 'finished';

export interface QuizSummary {
  id: string;
  title: string;
  subject: string;
  questionCount: number;
}

export interface Option {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  number: number;
  prompt: string;
  options: Option[];
}

export interface Player {
  id: string;
  name: string;
  score: number;
  hasAnswered: boolean;
}

export interface ReviewItem extends Question {
  correctOptionId: string;
  explanation: string;
  selectedOptionId: string | null;
}

export interface Room {
  code: string;
  mode: Mode;
  status: Status;
  quiz: QuizSummary;
  you: { id: string; isHost: boolean; selectedOptionId: string | null };
  players: Player[];
  serverTime: number;
  deadlineAt: number | null;
  question: Question | null;
  roundClosed: boolean;
  reveal: { correctOptionId: string; explanation: string } | null;
  review: ReviewItem[] | null;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('Can’t reach the quiz server. Check your connection.', 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError((data as { message?: string }).message ?? `Request failed (${response.status}).`, response.status);
  }
  return data as T;
}

export const api = {
  quizzes: () => request<{ quizzes: QuizSummary[] }>('/quizzes').then(r => r.quizzes),
  createRoom: (quizId: string, name: string, mode: Mode) =>
    request<{ token: string; room: Room }>('/rooms', { method: 'POST', body: { quizId, name, mode } }),
  joinRoom: (code: string, name: string) =>
    request<{ token: string; room: Room }>(`/rooms/${encodeURIComponent(code)}/join`, { method: 'POST', body: { name } }),
  room: (code: string, token: string) => request<Room>(`/rooms/${encodeURIComponent(code)}`, { token }),
  start: (code: string, token: string) =>
    request<Room>(`/rooms/${encodeURIComponent(code)}/start`, { method: 'POST', token }),
  answer: (code: string, token: string, questionId: string, optionId: string) =>
    request<Room>(`/rooms/${encodeURIComponent(code)}/answers`, { method: 'POST', token, body: { questionId, optionId } }),
  advance: (code: string, token: string, questionId: string) =>
    request<Room>(`/rooms/${encodeURIComponent(code)}/advance`, { method: 'POST', token, body: { questionId } }),
};

// Room codes use letters and digits without look-alikes (no I, O, 0, 1).
export const ROOM_CODE = /^[A-HJ-NP-Za-hj-np-z2-9]{6}$/;
