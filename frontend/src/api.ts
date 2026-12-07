// Client for the catalog, profiles and leaderboard in docs/quiz-api.md.
// Rooms live in rooms.ts (self-paced rooms, docs/self-paced-rooms.md).

export const API_BASE: string =
  import.meta.env.VITE_API_BASE || '/api/v1';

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
export interface QuizPage { quizzes: QuizSummary[]; total: number }
export interface QuizPageQuery { limit: number; offset: number; subjectId?: string; topicId?: string; search?: string }
export interface Profile { id: string; name: string }
export interface ProfileSession { google?: boolean; profile: Profile; token: string }
export interface LeaderboardEntry { isDemo?: boolean; rank: number; playerId: string; name: string; score: number; quizzesCompleted: number }
export interface LeaderboardScope { subjectId?: string; topicId?: string; quizId?: string }
export type LeaderboardPeriod = 'weekly' | 'monthly';
export interface WarmupQuestion { subjectId: string; topicId: string | null; id: string; context: string; prompt: string; options: { id: string; text: string }[] }
export type WarmupAnswer = { correct: false } | { correct: true; explanation: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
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

export interface GlobalPlayer extends Profile { invited: boolean; isDemo?: boolean; joined?: boolean }
export interface GlobalRoom { code: string; quiz: QuizSummary; creatorName: string }
export const api = {
  warmup: (after?: string) => request<{ question: WarmupQuestion | null }>(`/warmup${after ? `?after=${encodeURIComponent(after)}` : ''}`)
    .then(data => data.question),
  answerWarmup: (questionId: string, optionId: string) =>
    request<WarmupAnswer>('/warmup/answer', { method: 'POST', body: { questionId, optionId } }),
  presence: (token: string, available: boolean) =>
    request<{ invites: GlobalRoom[] }>('/global/presence', { method: 'POST', token, body: { available } }).then(r => r.invites),
  globalPlayers: (code: string, token: string) =>
    request<{ players: GlobalPlayer[] }>(`/rooms/${code}/global-players`, { token }).then(r => r.players),
  invite: (code: string, token: string, profileId: string) =>
    request(`/rooms/${code}/invites`, { method: 'POST', token, body: { profileId } }),
  subjects: () => request<{ subjects: Subject[] }>('/subjects').then(r => r.subjects),
  topics: (subjectId: string) =>
    request<{ topics: Topic[] }>(`/subjects/${encodeURIComponent(subjectId)}/topics`).then(r => r.topics),
  quizPage: ({ limit, offset, subjectId, topicId, search }: QuizPageQuery) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (subjectId) params.set('subjectId', subjectId);
    if (topicId) params.set('topicId', topicId);
    if (search) params.set('search', search);
    return request<QuizPage>(`/quizzes?${params}`);
  },
  quiz: (quizId: string) =>
    request<{ quiz: QuizSummary }>(`/quizzes/${encodeURIComponent(quizId)}`).then(r => r.quiz),
  topicQuizzes: (topicId: string) =>
    request<{ quizzes: QuizSummary[] }>(`/topics/${encodeURIComponent(topicId)}/quizzes`).then(r => r.quizzes),
  leaderboard: ({ subjectId, topicId, quizId, period }: LeaderboardScope & { period?: LeaderboardPeriod } = {}) => {
    const params = new URLSearchParams(period ? { period } : undefined);
    if (subjectId) params.set('subjectId', subjectId);
    if (topicId) params.set('topicId', topicId);
    if (quizId) params.set('quizId', quizId);
    return request<{ entries: LeaderboardEntry[] }>(`/leaderboard?${params}`).then(r => r.entries);
  },
  renameProfile: (token: string, name: string) =>
    request<{ profile: Profile }>('/profiles/me', { method: 'PATCH', token, body: { name } }),
  createProfile: (name: string) => request<ProfileSession>('/profiles', { method: 'POST', body: { name } }),
};
