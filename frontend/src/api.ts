// Client for the catalog, profiles and leaderboard in docs/quiz-api.md.
// Rooms live in rooms.ts (self-paced rooms, docs/self-paced-rooms.md).

export const API_BASE: string =
  import.meta.env.VITE_API_BASE ?? 'https://upsc-prep.2.24.61.239.nip.io/api/v1';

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
export interface LeaderboardEntry { isDemo?: boolean; rank: number; playerId: string; name: string; score: number; quizzesCompleted: number }
export interface LeaderboardScope { subjectId?: string; topicId?: string; quizId?: string }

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
  presence: (token: string, available: boolean) =>
    request<{ invites: GlobalRoom[] }>('/global/presence', { method: 'POST', token, body: { available } }).then(r => r.invites),
  globalPlayers: (code: string, token: string) =>
    request<{ players: GlobalPlayer[] }>(`/rooms/${code}/global-players`, { token }).then(r => r.players),
  invite: (code: string, token: string, profileId: string) =>
    request(`/rooms/${code}/invites`, { method: 'POST', token, body: { profileId } }),
  subjects: () => request<{ subjects: Subject[] }>('/subjects').then(r => r.subjects),
  topics: (subjectId: string) =>
    request<{ topics: Topic[] }>(`/subjects/${encodeURIComponent(subjectId)}/topics`).then(r => r.topics),
  quizzes: () => request<{ quizzes: QuizSummary[] }>('/quizzes').then(r => r.quizzes),
  quiz: (quizId: string) =>
    request<{ quiz: QuizSummary }>(`/quizzes/${encodeURIComponent(quizId)}`).then(r => r.quiz),
  topicQuizzes: (topicId: string) =>
    request<{ quizzes: QuizSummary[] }>(`/topics/${encodeURIComponent(topicId)}/quizzes`).then(r => r.quizzes),
  leaderboard: ({ subjectId, topicId, quizId }: LeaderboardScope = {}) => {
    const params = new URLSearchParams({ includeDemo: 'true' });
    if (subjectId) params.set('subjectId', subjectId);
    if (topicId) params.set('topicId', topicId);
    if (quizId) params.set('quizId', quizId);
    return request<{ entries: LeaderboardEntry[] }>(`/leaderboard?${params}`).then(r => r.entries);
  },
  renameProfile: (token: string, name: string) =>
    request<{ profile: Profile }>('/profiles/me', { method: 'PATCH', token, body: { name } }),
  createProfile: (name: string) => request<ProfileSession>('/profiles', { method: 'POST', body: { name } }),
};
