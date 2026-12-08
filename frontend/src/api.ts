// Client for the catalog, profiles and leaderboard in docs/quiz-api.md.
// Rooms live in rooms.ts (self-paced rooms, docs/self-paced-rooms.md).
import { cachedPublic, readPublicCache } from './publicCache';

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

export interface DailyPractice { quiz: QuizSummary | null; refreshAt: number }
export interface Subject { id: string; title: string; topicCount: number }
export interface Topic { id: string; title: string; subjectId: string; quizCount: number }
export interface QuizPage { quizzes: QuizSummary[]; total: number }
export interface QuizPageQuery { limit: number; offset: number; subjectId?: string; topicId?: string; search?: string; classLevel?: string }
export type LibraryDimension = 'subjectId' | 'classLevel' | 'topicId' | 'sourceId' | 'chapterId';
export type LibraryScope = Partial<Record<LibraryDimension, string>> & { search?: string };
export interface LibraryTopic {
  topicId: string;
  title: string;
  subjectId: string;
  subject: string;
  available: number;
}
export interface LibraryPage extends QuizPage {
  topics?: LibraryTopic[];
  topicTotal?: number;
  next?: number | null;
  available?: number;
  facets?: Partial<Record<LibraryDimension, { value: string; label: string }[]>>;
  applied?: Partial<Record<LibraryDimension, string>>;
}
export interface Profile { id: string; name: string }
export interface ProfileSession { google?: boolean; profile: Profile; token: string }
export interface LeaderboardEntry { isDemo?: boolean; rank: number; playerId: string; name: string; score: number; quizzesCompleted: number }
export interface LeaderboardScope { subjectId?: string; topicId?: string; quizId?: string }
export type LeaderboardPeriod = 'weekly' | 'monthly';
export interface QuestionSource {
  title: string;
  publisher: string;
  url: string | null;
  license: string;
  licenseUrl: string | null;
}
export interface WarmupQuestion { subject: string; subjectId: string; topicId: string | null; id: string; context: string; prompt: string; options: { id: string; text: string }[]; source?: QuestionSource }
export type WarmupAnswer = { correct: false } | { correct: true; explanation: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  if (import.meta.env.MODE === 'telegram') {
    const sdk = window.Telegram?.WebApp?.Serverless;
    if (!sdk) throw new ApiError('Open Quiz Battle in Telegram to play.', 401);
    const [route, search] = path.split('?');
    const input = { path: route, method: init.method ?? 'GET', query: Object.fromEntries(new URLSearchParams(search)), body: init.body ?? {} };
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new ApiError('Telegram took too long to respond.', 0)), 15000);
      try {
        sdk.call<T>('quiz', input, (error, result) => {
          window.clearTimeout(timer);
          if (error) reject(new ApiError(error.message, error.parameters?.status ?? (error.type === 'UNAUTHORIZED' ? 401 : 0)));
          else resolve(result);
        });
      } catch {
        window.clearTimeout(timer);
        reject(new ApiError('Reopen Quiz Battle from the Telegram bot.', 401));
      }
    });
  }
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

const cacheKey = (path: string) => `${import.meta.env.MODE === 'telegram' ? 'tg' : API_BASE}${path}`;
const publicRequest = <T>(path: string, ttl = 5 * 60_000) =>
  cachedPublic(cacheKey(path), () => request<T>(path), () => Date.now() + ttl);

export interface GlobalPlayer extends Profile { invited: boolean; isDemo?: boolean; joined?: boolean }
export interface GlobalRoom { code: string; quiz: QuizSummary; creatorName: string }
export const api = {
  practiceCapacity: (quizId: string) => request<{ available: number }>(`/practice/capacity${quizId ? `?quizId=${encodeURIComponent(quizId)}` : ''}`),
  cachedDaily: () => readPublicCache<DailyPractice>(cacheKey('/daily-practice')),
  dailyPractice: () => cachedPublic(cacheKey('/daily-practice'),
    () => request<DailyPractice>('/daily-practice'), data => data.refreshAt),
  warmup: (after?: string) => publicRequest<{ question: WarmupQuestion | null }>(`/warmup${after ? `?after=${encodeURIComponent(after)}` : ''}`)
    .then(data => data.question),
  answerWarmup: (questionId: string, optionId: string) =>
    request<WarmupAnswer>('/warmup/answer', { method: 'POST', body: { questionId, optionId } }),
  presence: (token: string, available: boolean) =>
    request<{ invites: GlobalRoom[] }>('/global/presence', { method: 'POST', token, body: { available } }).then(r => r.invites),
  globalPlayers: (code: string, token: string) =>
    request<{ players: GlobalPlayer[] }>(`/rooms/${code}/global-players`, { token }).then(r => r.players),
  invite: (code: string, token: string, profileId: string) =>
    request(`/rooms/${code}/invites`, { method: 'POST', token, body: { profileId } }),
  subjects: () => publicRequest<{ subjects: Subject[] }>('/subjects').then(r => r.subjects),
  topics: (subjectId: string) =>
    publicRequest<{ topics: Topic[] }>(`/subjects/${encodeURIComponent(subjectId)}/topics`).then(r => r.topics),
  libraryTopics: (scope: LibraryScope, offset: number) => {
    const params = new URLSearchParams({ view: 'topics', limit: '16', offset: String(offset) });
    for (const [key, value] of Object.entries(scope)) if (value) params.set(key, value);
    return publicRequest<LibraryPage>(`/library?${params}`, 60_000);
  },
  quizPage: ({ limit, offset, subjectId, topicId, search, classLevel }: QuizPageQuery) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (subjectId) params.set('subjectId', subjectId);
    if (topicId) params.set('topicId', topicId);
    if (search) params.set('search', search);
    if (classLevel) params.set('classLevel', classLevel);
    return publicRequest<QuizPage>(`/quizzes?${params}`);
  },
  quiz: (quizId: string) =>
    publicRequest<{ quiz: QuizSummary }>(`/quizzes/${encodeURIComponent(quizId)}`).then(r => r.quiz),
  topicQuizzes: (topicId: string) =>
    publicRequest<{ quizzes: QuizSummary[] }>(`/topics/${encodeURIComponent(topicId)}/quizzes`).then(r => r.quizzes),
  leaderboardPage: ({ subjectId, topicId, quizId, period, offset }: LeaderboardScope & { period?: LeaderboardPeriod; offset: number }) => {
    const params = new URLSearchParams({ limit: '16', offset: String(offset) });
    if (period) params.set('period', period);
    if (subjectId) params.set('subjectId', subjectId);
    if (topicId) params.set('topicId', topicId);
    if (quizId) params.set('quizId', quizId);
    return request<{ entries: LeaderboardEntry[]; next: number | null }>(`/leaderboard?${params}`);
  },
  renameProfile: (token: string, name: string) =>
    request<{ profile: Profile }>('/profiles/me', { method: 'PATCH', token, body: { name } }),
  createProfile: (name: string) => request<ProfileSession>('/profiles', { method: 'POST', body: { name } }),
};
