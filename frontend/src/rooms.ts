// Self-paced rooms, as proposed in docs/self-paced-rooms.md.
//
// `rooms()` talks to the real API once the backend serves GET /rooms/public.
// Until then it falls back to a local stand-in (src/mock/mockRooms.ts) that
// keeps rooms in localStorage, so the flow can be built and demoed today.
// Set VITE_ROOMS=api or VITE_ROOMS=mock to force one.

import { API_BASE, ApiError, request, type ProfileSession, type QuizSummary } from './api';
import { mockRooms } from './mock/mockRooms';

export type Visibility = 'private' | 'public';
export type AttemptState = 'notStarted' | 'playing' | 'finished';
export const DURATIONS = [1, 24, 72, 168] as const;
export type DurationHours = (typeof DURATIONS)[number];
export const ROUND_MS = 30_000;

export interface Option { id: string; text: string }
export interface Question { id: string; number: number; prompt: string; options: Option[] }
export interface ReviewItem extends Question { correctOptionId: string; explanation: string; selectedOptionId: string | null }

export interface RoomPlayer { id: string; name: string; isCreator: boolean; attempt: AttemptState }

export interface Standings {
  finished: { rank: number; playerId: string; name: string; score: number; finishedAt: number; totalTimeMs: number }[];
  playing: { playerId: string; name: string; questionNumber: number }[];
  notStarted: { playerId: string; name: string }[];
}

export interface Room {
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
  quiz: QuizSummary;
  creatorName: string;
  playerCount: number;
  finishedCount: number;
  topScore: number | null;
  closesAt: number;
}

export interface Joined { token: string; room: Room }

export interface RoomsClient {
  kind: 'api' | 'mock';
  publicRooms(filter?: { quizId?: string; subjectId?: string; limit?: number }): Promise<PublicRoom[]>;
  create(quizId: string, profile: ProfileSession, durationHours: DurationHours, visibility: Visibility): Promise<Joined>;
  join(code: string, profile: ProfileSession): Promise<Joined>;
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
  publicRooms: ({ quizId, subjectId, limit } = {}) => {
    const q = new URLSearchParams();
    if (quizId) q.set('quizId', quizId);
    if (subjectId) q.set('subjectId', subjectId);
    if (limit) q.set('limit', String(limit));
    return request<{ rooms: PublicRoom[] }>(`/rooms/public?${q}`).then(r => r.rooms);
  },
  create: (quizId, profile, durationHours, visibility) =>
    request<Joined>('/rooms', { method: 'POST', body: { quizId, profileToken: profile.token, durationHours, visibility } }),
  join: (code, profile) => request<Joined>(`/rooms/${enc(code)}/join`, { method: 'POST', body: { profileToken: profile.token } }),
  get: (code, token) => request<Room>(`/rooms/${enc(code)}`, { token }),
  setVisibility: (code, token, visibility) => request<Room>(`/rooms/${enc(code)}`, { method: 'PATCH', token, body: { visibility } }),
  close: (code, token) => request<Room>(`/rooms/${enc(code)}/close`, { method: 'POST', token }),
  start: (code, token) => request<Room>(`/rooms/${enc(code)}/start`, { method: 'POST', token }),
  answer: (code, token, questionId, optionId) =>
    request<Room>(`/rooms/${enc(code)}/answers`, { method: 'POST', token, body: { questionId, optionId } }),
  advance: (code, token, questionId) =>
    request<Room>(`/rooms/${enc(code)}/advance`, { method: 'POST', token, body: { questionId } }),
};

let chosen: Promise<RoomsClient> | null = null;

/** The rooms client: the real API when it supports self-paced rooms, else the local stand-in. */
export function rooms(): Promise<RoomsClient> {
  if (chosen) return chosen;
  const forced = import.meta.env.VITE_ROOMS as string | undefined;
  if (forced === 'api') return (chosen = Promise.resolve(apiRooms));
  if (forced === 'mock') return (chosen = Promise.resolve(mockRooms));
  // The live-room API also serves /rooms/public, so only switch when the backend
  // says it supports self-paced rooms (proposal: `"selfPaced": true` in that response).
  chosen = fetch(`${API_BASE}/rooms/public?limit=1`, { signal: AbortSignal.timeout(8000) })
    .then(r => (r.ok ? r.json() : null))
    .then((body: { selfPaced?: boolean } | null) => (body?.selfPaced ? apiRooms : mockRooms))
    .catch(() => mockRooms);
  return chosen;
}

export { ApiError };

// Room codes use letters and digits without look-alikes (no I, O, 0, 1).
export const ROOM_CODE = /^[A-HJ-NP-Za-hj-np-z2-9]{6}$/;
