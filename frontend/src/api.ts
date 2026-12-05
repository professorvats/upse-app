// Client for the quiz API described in docs/quiz-api.md.

export const API_BASE: string =
  import.meta.env.VITE_API_BASE ?? 'https://upsc-prep.2.24.61.239.nip.io/api/v1';

export type Mode = 'solo' | 'multiplayer';
export type Status = 'lobby' | 'active' | 'finished';

export interface QuizSummary {
  id: string;
  title: string;
  subject: string;
  subjectId: string | null;
  topicId: string | null;
  questionCount: number;
}

export interface Subject { id: string; title: string; topicCount: number }
export interface Topic { id: string; title: string; subjectId: string; quizCount: number }
export interface Profile { id: string; name: string }
export interface ProfileSession { profile: Profile; token: string }
export interface LeaderboardEntry { rank: number; playerId: string; name: string; score: number; quizzesCompleted: number }
export interface LeaderboardScope { subjectId?: string; topicId?: string; quizId?: string }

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

export interface GlobalRoom {
  code: string;
  quiz: QuizSummary;
  creatorName: string;
  playerCount: number;
  status: 'lobby' | 'active';
}
export interface GlobalPlayer extends Profile { invited: boolean }

export interface Player {
  isDemo: boolean;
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
  result: { score: number; maxScore: number; answeredCount: number } | null;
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
      signal: AbortSignal.timeout(15_000),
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
  subjects: () => request<{ subjects: Subject[] }>('/subjects').then(r => r.subjects),
  topics: (subjectId: string) =>
    request<{ topics: Topic[] }>(`/subjects/${encodeURIComponent(subjectId)}/topics`).then(r => r.topics),
  quizzes: () => request<{ quizzes: QuizSummary[] }>('/quizzes').then(r => r.quizzes),
  quiz: (quizId: string) =>
    request<{ quiz: QuizSummary }>(`/quizzes/${encodeURIComponent(quizId)}`).then(r => r.quiz),
  topicQuizzes: (topicId: string) =>
    request<{ quizzes: QuizSummary[] }>(`/topics/${encodeURIComponent(topicId)}/quizzes`).then(r => r.quizzes),
  leaderboard: ({ subjectId, topicId, quizId }: LeaderboardScope = {}) => {
    const params = new URLSearchParams();
    if (subjectId) params.set('subjectId', subjectId);
    if (topicId) params.set('topicId', topicId);
    if (quizId) params.set('quizId', quizId);
    return request<{ entries: LeaderboardEntry[] }>(`/leaderboard?${params}`).then(r => r.entries);
  },
  publicRooms: () => request<{ rooms: GlobalRoom[] }>('/rooms/public').then(r => r.rooms),
  presence: (token: string, available: boolean) =>
    request<{ invites: GlobalRoom[] }>('/global/presence', { method: 'POST', token, body: { available } }).then(r => r.invites),
  globalPlayers: (code: string, token: string) =>
    request<{ players: GlobalPlayer[] }>(`/rooms/${code}/global-players`, { token }).then(r => r.players),
  invite: (code: string, token: string, profileId: string) =>
    request<{ invited: boolean }>(`/rooms/${code}/invites`, { method: 'POST', token, body: { profileId } }),
  createProfile: (name: string) => request<ProfileSession>('/profiles', { method: 'POST', body: { name } }),
  createRoom: (quizId: string, name: string, mode: Mode, profileToken?: string, visibility?: 'public' | 'private', demoPlayers?: boolean) =>
    request<{ token: string; room: Room }>('/rooms', { method: 'POST', body: { quizId, name, mode, profileToken, visibility, demoPlayers } }),
  joinRoom: (code: string, name: string, profileToken?: string) =>
    request<{ token: string; room: Room }>(`/rooms/${encodeURIComponent(code)}/join`, { method: 'POST', body: { name, profileToken } }),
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
