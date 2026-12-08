import { loadProfile } from './session';
import { ApiError, request, type ProfileSession, type QuestionSource, type QuizSummary } from './api';


export type Visibility = 'private' | 'public';
export type AttemptState = 'notStarted' | 'playing' | 'finished';
export const DURATIONS = [1, 24, 72, 168] as const;
export type DurationHours = (typeof DURATIONS)[number];
export const ROUND_MS = 30_000;

export interface Option { id: string; text: string }
export interface Question { subject?: string; subjectId?: string; topicId?: string | null; id: string; number: number; prompt: string; options: Option[]; source?: QuestionSource }
export interface ReviewItem extends Question { correctOptionId: string; explanation: string; selectedOptionId: string | null }

export interface RoomPlayer { isDemo?: boolean; id: string; name: string; isCreator: boolean; attempt: AttemptState }

export interface Standings {
  invited?: { profileId: string; name: string }[];
  finished: { isDemo?: boolean; rank: number; playerId: string; name: string; score: number; finishedAt: number; totalTimeMs: number }[];
  playing: { isDemo?: boolean; playerId: string; name: string; questionNumber: number }[];
  notStarted: { playerId: string; name: string }[];
}

export interface Room {
  sessionMinutes?: number;
  randomCount?: boolean;
  publishedCount?: number;
  mode?: 'solo' | 'multiplayer';
  canAdvance?: boolean;
  durationHours?: DurationHours;
  demoPlayers?: boolean;
  code: string;
  quiz: QuizSummary;
  visibility: Visibility;
  status: 'open' | 'closed';
  closesAt: number;
  serverTime: number;
  creatorName: string;
  you: { id: string; isCreator: boolean; attempt: AttemptState; selectedOptionId: string | null };
  players: RoomPlayer[];
  question: Question | null;
  deadlineAt: number | null;
  reveal: { correctOptionId: string; explanation: string } | null;
  result: { score: number; maxScore: number; answeredCount: number } | null;
  review: ReviewItem[] | null;
  standings: Standings | null;
}

export interface PublicRoom {
  code: string;
  owned?: 0 | 1;
  quiz: QuizSummary;
  creatorName: string;
  playerCount: number;
  finishedCount: number;
  playingCount?: number;
  topScore: number | null;
  closesAt: number;
}

export interface Joined { token: string; room: Room }

export interface HistoryEntry {
  code: string;
  quiz: QuizSummary;
  score: number;
  finishedAt: number;
  answeredCount?: number;
  accuracy?: number | null;
  placement?: { rank: number; total: number } | null;
}
export interface HistoryPage { entries: HistoryEntry[]; next: number | null }
export interface RoomSettings { questionCount?: number; quizId: string; visibility: Visibility; durationHours?: DurationHours; demoPlayers: boolean }

export interface RoomsClient {
  history(profile: ProfileSession): Promise<HistoryEntry[]>;
  historyPage?(profile: ProfileSession, offset: number): Promise<HistoryPage>;
  saveSettings(code: string, token: string, settings: RoomSettings): Promise<Room>;
  kind: 'api' | 'mock';
  createdRooms(profile: ProfileSession, subjectId?: string): Promise<PublicRoom[]>;
  publicRooms(filter?: { quizId?: string; subjectId?: string; limit?: number; offset?: number; feed?: 'home' }): Promise<PublicRoom[]>;
  create(quizId: string, profile: ProfileSession, durationHours: DurationHours, visibility: Visibility, demoPlayers?: boolean, mode?: 'solo', questionCount?: number): Promise<Joined>;
  join(code: string, profile: ProfileSession, start?: boolean): Promise<Joined>;
  get(code: string, token: string): Promise<Room>;
  setVisibility(code: string, token: string, visibility: Visibility): Promise<Room>;
  close(code: string, token: string): Promise<Room>;
  start(code: string, token: string): Promise<Room>;
  answer(code: string, token: string, questionId: string, optionId: string): Promise<Room>;
  advance(code: string, token: string, questionId: string): Promise<Room>;
}

const enc = encodeURIComponent;

const apiRooms: RoomsClient = {
  kind: 'api',
  historyPage: (profile, offset) => request<HistoryPage>(`/profiles/history?limit=12&offset=${offset}`, { token: profile.token }),
  history: profile => request<{ entries: HistoryEntry[] }>('/profiles/history', { token: profile.token }).then(r => r.entries),
  saveSettings: (code, token, settings) => request<Room>(`/rooms/${enc(code)}`, { method: 'PATCH', token, body: settings }),
  createdRooms: (profile, subjectId) => {
    const query = subjectId ? '?subjectId=' + enc(subjectId) : '';
    return request<{ rooms: PublicRoom[] }>(`/profiles/rooms${query}`, { token: profile.token }).then(r => r.rooms);
  },
  publicRooms: ({ quizId, subjectId, limit, offset, feed } = {}) => {
    const q = new URLSearchParams({ pace: 'self' });
    if (quizId) q.set('quizId', quizId);
    if (subjectId) q.set('subjectId', subjectId);
    if (limit) q.set('limit', String(limit));
    if (offset) q.set('offset', String(offset));
    if (feed) q.set('feed', feed);
    return request<{ rooms: PublicRoom[] }>(`/rooms/public?${q}`, { token: loadProfile()?.token }).then(r => r.rooms);
  },
  create: (quizId, profile, durationHours, visibility, demoPlayers = false, mode, questionCount) =>
    request<Joined>('/rooms', { method: 'POST', body: { quizId: quizId || undefined, profileToken: profile.token, durationHours, visibility, demoPlayers, mode, questionCount } }),
  join: (code, profile, start) => request<Joined>(`/rooms/${enc(code)}/join`, { method: 'POST', body: { profileToken: profile.token, start } }),
  get: (code, token) => request<Room>(`/rooms/${enc(code)}`, { token }),
  setVisibility: (code, token, visibility) => request<Room>(`/rooms/${enc(code)}`, { method: 'PATCH', token, body: { visibility } }),
  close: (code, token) => request<Room>(`/rooms/${enc(code)}/close`, { method: 'POST', token }),
  start: (code, token) => request<Room>(`/rooms/${enc(code)}/start`, { method: 'POST', token }),
  answer: (code, token, questionId, optionId) =>
    request<Room>(`/rooms/${enc(code)}/answers`, { method: 'POST', token, body: { questionId, optionId, autoAdvance: true } }),
  advance: (code, token, questionId) =>
    request<Room>(`/rooms/${enc(code)}/advance`, { method: 'POST', token, body: { questionId } }),
};

export async function rooms(): Promise<RoomsClient> {
  if (import.meta.env.DEV && import.meta.env.VITE_ROOMS === 'mock') {
    return (await import('./mock/mockRooms')).mockRooms;
  }
  return apiRooms;
}

export { ApiError };

// Room codes use letters and digits without look-alikes (no I, O, 0, 1).
export const ROOM_CODE = /^[A-HJ-NP-Za-hj-np-z2-9]{6}$/;
