// Local stand-in for self-paced rooms (docs/self-paced-rooms.md), used until the
// backend ships them. Rooms live in localStorage, so tabs and windows of the same
// browser share them. A few sample public rooms are seeded so the open-rooms list
// isn't empty. Scores here do not reach the global leaderboard.

import { loadProfile } from '../session';
import { ApiError, type ProfileSession, type QuizSummary } from '../api';
import type { DurationHours, Joined, PublicRoom, Room, RoomsClient, Standings, Visibility } from '../rooms';
import { quizzes, subjects, topics, type MockQuiz } from './quizData';

const KEY = 'upsc-prep:mock-rooms:v1';
const ROUND_MS = 30_000;
const MAX_PLAYERS = 50;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HOUR = 3_600_000;

interface Answer { optionId: string | null; ms: number }
interface MPlayer {
  id: string; name: string; profileId: string; token: string; joinedAt: number;
  startedAt: number | null; index: number; shownAt: number | null; answers: Answer[]; finishedAt: number | null;
}
interface MRoom {
  mode?: 'solo';
  code: string; quizId: string; visibility: Visibility; createdAt: number; closesAt: number;
  creatorId: string; players: MPlayer[];
}
interface Db { rooms: Record<string, MRoom> }

const fail = (status: number, message: string): never => { throw new ApiError(message, status); };
const rid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

function quizOf(id: string): MockQuiz {
  if (!id) return { id: '', title: 'Quiz room', topicId: '', questions: [] };
  return quizzes.find(q => q.id === id) ?? fail(404, 'Quiz not found.');
}

function summary(quiz: MockQuiz): QuizSummary {
  const topic = topics.find(t => t.id === quiz.topicId);
  const subject = subjects.find(s => s.id === topic?.subjectId);
  return {
    id: quiz.id, title: quiz.title, subject: subject?.title ?? '', subjectId: subject?.id ?? null,
    topicId: topic?.id ?? null, questionCount: quiz.questions.length,
  };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Db;
  } catch { /* fall through to a fresh store */ }
  const db = seed();
  save(db);
  return db;
}

function save(db: Db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full or blocked */ }
}

function newCode(db: Db) {
  for (;;) {
    const code = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    if (!db.rooms[code]) return code;
  }
}

/** Applies the per-player deadline: an unanswered question past 30 s counts as unanswered. */
function expire(p: MPlayer, now: number) {
  if (p.startedAt !== null && p.finishedAt === null && p.shownAt !== null && !p.answers[p.index] && now >= p.shownAt + ROUND_MS) {
    p.answers[p.index] = { optionId: null, ms: ROUND_MS };
  }
}

const attemptOf = (p: MPlayer) => (p.finishedAt !== null ? 'finished' : p.startedAt !== null ? 'playing' : 'notStarted');
const scoreOf = (p: MPlayer, quiz: MockQuiz) =>
  p.answers.filter((a, i) => a && a.optionId === quiz.questions[i]?.correctOptionId).length;
const timeOf = (p: MPlayer) => p.answers.reduce((sum, a) => sum + (a?.ms ?? 0), 0);

function standings(room: MRoom, quiz: MockQuiz): Standings {
  const done = room.players.filter(p => p.finishedAt !== null)
    .map(p => ({ p, score: scoreOf(p, quiz), time: timeOf(p) }))
    .sort((a, b) => b.score - a.score || a.time - b.time);
  return {
    finished: done.map((d, i) => ({ rank: i + 1, playerId: d.p.id, name: d.p.name, score: d.score, finishedAt: d.p.finishedAt!, totalTimeMs: d.time })),
    playing: room.players.filter(p => attemptOf(p) === 'playing').map(p => ({ playerId: p.id, name: p.name, questionNumber: p.index + 1 })),
    notStarted: room.players.filter(p => attemptOf(p) === 'notStarted').map(p => ({ playerId: p.id, name: p.name })),
  };
}

function state(room: MRoom, me: MPlayer, now: number): Room {
  const quiz = quizOf(room.quizId);
  room.players.forEach(p => expire(p, now));
  const attempt = attemptOf(me);
  const playing = attempt === 'playing';
  const q = playing ? quiz.questions[me.index] : null;
  const answer = playing ? me.answers[me.index] : undefined;
  const creator = room.players.find(p => p.id === room.creatorId);
  return {
    code: room.code, mode: room.mode ?? 'multiplayer',
    quiz: summary(quiz),
    visibility: room.visibility,
    status: now < room.closesAt ? 'open' : 'closed',
    durationHours: ((room.closesAt - room.createdAt) / HOUR) as DurationHours,
    closesAt: room.closesAt,
    serverTime: now,
    creatorName: creator?.name ?? '',
    you: { id: me.id, isCreator: me.id === room.creatorId, attempt, selectedOptionId: answer?.optionId ?? null },
    players: room.players.map(p => ({ id: p.id, name: p.name, isCreator: p.id === room.creatorId, attempt: attemptOf(p) })),
    question: q ? { id: q.id, number: me.index + 1, prompt: q.prompt, options: q.options } : null,
    deadlineAt: q && !answer && me.shownAt !== null ? me.shownAt + ROUND_MS : null,
    canAdvance: Boolean(q && answer),
    reveal: null,
    result: attempt === 'finished'
      ? { score: scoreOf(me, quiz), maxScore: quiz.questions.length, answeredCount: me.answers.filter(a => a?.optionId).length }
      : null,
    review: attempt === 'finished'
      ? quiz.questions.map((item, i) => ({
          id: item.id, number: i + 1, prompt: item.prompt, options: item.options,
          correctOptionId: item.correctOptionId, explanation: item.explanation, selectedOptionId: me.answers[i]?.optionId ?? null,
        }))
      : null,
    standings: attempt === 'finished' ? standings(room, quiz) : null,
  };
}

/** Runs `fn` on a fresh copy of the store and saves it, like a database transaction. */
function tx<T>(fn: (db: Db, now: number) => T): Promise<T> {
  const db = load();
  const now = Date.now();
  try {
    const out = fn(db, now);
    save(db);
    return new Promise(resolve => setTimeout(() => resolve(out), 120));
  } catch (error) {
    return Promise.reject(error);
  }
}

function roomAndPlayer(db: Db, code: string, token: string) {
  const room = db.rooms[code.toUpperCase()] ?? fail(404, 'Room not found.');
  const me = room.players.find(p => p.token === token) ?? fail(401, 'A valid player token for this room is required.');
  return { room, me };
}

function currentQuestion(room: MRoom, me: MPlayer, questionId: string, now: number) {
  if (attemptOf(me) !== 'playing') fail(409, 'You are not playing this quiz right now.');
  expire(me, now);
  const q = quizOf(room.quizId).questions[me.index];
  if (q.id !== questionId) fail(409, 'This request is for a different question.');
  return q;
}

function roomSummary(r: MRoom): PublicRoom {
  const quiz = quizOf(r.quizId);
  const done = r.players.filter(p => p.finishedAt !== null);
  return {
    code: r.code, quiz: summary(quiz),
    creatorName: r.players.find(p => p.id === r.creatorId)?.name ?? '',
    playerCount: r.players.length, finishedCount: done.length,
    topScore: done.length ? Math.max(...done.map(p => scoreOf(p, quiz))) : null,
    closesAt: r.closesAt,
  };
}

export const mockRooms: RoomsClient = {
  kind: 'mock',
  history: profile => tx(db => Object.values(db.rooms).flatMap(room => {
    const me = room.players.find(p => p.profileId === profile.profile.id);
    const quiz = quizOf(room.quizId);
    return me?.finishedAt ? [{ code: room.code, quiz: summary(quiz), score: scoreOf(me, quiz), finishedAt: me.finishedAt }] : [];
  }).sort((a, b) => b.finishedAt - a.finishedAt)),

  saveSettings: (code, token, settings) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    if (me.id !== room.creatorId) fail(403, 'Only the room creator can change this.');
    if (now >= room.closesAt) fail(409, 'This room has closed.');
    if (room.mode === 'solo' && (settings.visibility === 'public' || settings.demoPlayers)) fail(400, 'Solo quizzes are private.');
    if (settings.quizId !== room.quizId && room.players.some(p => p.startedAt !== null)) fail(409, 'A player has started. Keep this quiz or create another room.');
    quizOf(settings.quizId);
    const end = settings.durationHours === undefined ? room.closesAt : room.createdAt + Math.min(settings.durationHours, 24) * HOUR;
    if (end <= now) fail(409, 'Choose a duration that keeps the room open.');
    Object.assign(room, { quizId: settings.quizId, visibility: settings.visibility, closesAt: end });
    return state(room, me, now);
  }),

  createdRooms: (profile, subjectId) => tx((db, now) => Object.values(db.rooms)
    .filter(room => room.mode !== 'solo' && now < room.closesAt && room.players.some(p => p.id === room.creatorId && p.profileId === profile.profile.id))
    .map(roomSummary)
    .filter(room => !subjectId || room.quiz.subjectId === subjectId)),

  publicRooms: ({ quizId, subjectId, limit = 20, offset = 0, feed } = {}) => tx((db, now) => {
    const profileId = loadProfile()?.profile.id;
    if (feed === 'home') {
      return Object.values(db.rooms)
        .filter(room => room.mode !== 'solo' && room.closesAt > now)
        .map(room => ({
          room, owned: Boolean(profileId && room.players.some(player => player.id === room.creatorId && player.profileId === profileId)),
        }))
        .filter(({ room }) => {
          if (!room.quizId) return false;
          const member = profileId && room.players.find(player => player.profileId === profileId);
          if (member) return member.finishedAt === null;
          return room.visibility === 'public' && room.players.length < MAX_PLAYERS
            && room.players.some(player => player.finishedAt === null);
        })
        .sort((a, b) => Number(b.owned) - Number(a.owned) || b.room.createdAt - a.room.createdAt
          || a.room.code.localeCompare(b.room.code))
        .slice(offset, offset + limit)
        .map(({ room, owned }) => ({ ...roomSummary(room), owned: owned ? 1 : 0 }));
    }
    const list: PublicRoom[] = Object.values(db.rooms)
      .filter(r => r.quizId && r.visibility === 'public' && now < r.closesAt && r.players.some(p => p.finishedAt === null)
        && !r.players.some(p => p.profileId === profileId && p.finishedAt !== null))
      .map(roomSummary)
      .filter(r => (!quizId || r.quiz.id === quizId) && (!subjectId || r.quiz.subjectId === subjectId))
      .sort((a, b) => b.playerCount - a.playerCount || a.closesAt - b.closesAt);
    return list.slice(offset, offset + limit);
  }),

  create: (quizId: string, profile: ProfileSession, durationHours: DurationHours, visibility: Visibility, _demos, mode) => tx((db, now): Joined => {
    quizOf(quizId);
    const code = newCode(db);
    const me = player(profile, now);
    db.rooms[code] = { code, quizId, mode, visibility, createdAt: now, closesAt: now + Math.min(durationHours, 24) * HOUR, creatorId: me.id, players: [me] };
    return { token: me.token, room: state(db.rooms[code], me, now) };
  }),

  join: (code: string, profile: ProfileSession) => tx((db, now): Joined => {
    const room = db.rooms[code.toUpperCase()] ?? fail(404, 'Room not found. Check the code.');
    const existing = room.players.find(p => p.profileId === profile.profile.id);
    if (existing) return { token: existing.token, room: state(room, existing, now) };
    if (room.mode === 'solo') fail(403, 'Solo quizzes are private to the player.');
    if (now >= room.closesAt) fail(409, 'This room has closed.');
    if (room.players.length >= MAX_PLAYERS) fail(409, 'This room is full.');
    const me = player(profile, now);
    room.players.push(me);
    return { token: me.token, room: state(room, me, now) };
  }),

  get: (code, token) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    return state(room, me, now);
  }),

  setVisibility: (code, token, visibility) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    if (me.id !== room.creatorId) fail(403, 'Only the room creator can change this.');
    if (now >= room.closesAt) fail(409, 'This room has closed.');
    if (room.mode === 'solo' && visibility === 'public') fail(400, 'Solo quizzes are private.');
    room.visibility = visibility;
    return state(room, me, now);
  }),

  close: (code, token) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    if (me.id !== room.creatorId) fail(403, 'Only the room creator can close it.');
    room.closesAt = Math.min(room.closesAt, now);
    return state(room, me, now);
  }),

  start: (code, token) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    if (!room.quizId) fail(409, 'Choose a quiz before starting.');
    if (me.startedAt === null) {
      if (now >= room.closesAt) fail(409, 'This room has closed.');
      me.startedAt = now;
      me.index = 0;
      me.shownAt = now;
    }
    return state(room, me, now);
  }),

  answer: (code, token, questionId, optionId) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    const q = currentQuestion(room, me, questionId, now);
    const previous = me.answers[me.index];
    if (previous) {
      if (previous.optionId === optionId) return state(room, me, now);
      fail(409, previous.optionId ? 'Your answer is already locked in.' : 'Time ran out for this question.');
    }
    if (!q.options.some(o => o.id === optionId)) fail(400, 'Invalid option.');
    me.answers[me.index] = { optionId, ms: now - (me.shownAt ?? now) };
    return state(room, me, now);
  }),

  advance: (code, token, questionId) => tx((db, now) => {
    const { room, me } = roomAndPlayer(db, code, token);
    currentQuestion(room, me, questionId, now);
    if (!me.answers[me.index]) fail(409, 'Answer the question or wait for the timer first.');
    me.index += 1;
    if (me.index >= quizOf(room.quizId).questions.length) {
      me.finishedAt = now;
      me.shownAt = null;
    } else {
      me.shownAt = now;
    }
    return state(room, me, now);
  }),
};

function player(profile: ProfileSession, now: number): MPlayer {
  return {
    id: rid(), name: profile.profile.name, profileId: profile.profile.id, token: rid() + rid(), joinedAt: now,
    startedAt: null, index: 0, shownAt: null, answers: [], finishedAt: null,
  };
}

// ---- Sample public rooms ---------------------------------------------------

function bot(name: string, quiz: MockQuiz, now: number, finish: { score: number; seconds: number } | { playingAt: number } | null): MPlayer {
  const p = player({ profile: { id: `sample-${name}`, name }, token: '' }, now - 2 * HOUR);
  if (!finish) return p;
  p.startedAt = now - HOUR;
  if ('playingAt' in finish) {
    // Shown long ago, so their current question has timed out; reads as "still playing".
    for (let i = 0; i < finish.playingAt - 1; i++) p.answers.push({ optionId: quiz.questions[i].correctOptionId, ms: 9000 });
    p.index = finish.playingAt - 1;
    p.shownAt = now + 10 * 365 * 24 * HOUR; // keeps the sample player mid-question
    return p;
  }
  const per = Math.round((finish.seconds * 1000) / quiz.questions.length);
  quiz.questions.forEach((q, i) => {
    const wrong = q.options.find(o => o.id !== q.correctOptionId)!.id;
    p.answers.push({ optionId: i < finish.score ? q.correctOptionId : wrong, ms: per });
  });
  p.index = quiz.questions.length;
  p.finishedAt = now - HOUR / 2;
  return p;
}

function seed(): Db {
  const now = Date.now();
  const make = (quizId: string, closesInHours: number, people: [string, Parameters<typeof bot>[3]][]): MRoom => {
    const quiz = quizOf(quizId);
    const players = people.map(([name, f]) => bot(name, quiz, now, f));
    const code = ['PQ7RTA', 'WX4KMB', 'HN8DFC'][Object.keys(rooms).length];
    return { code, quizId, visibility: 'public', createdAt: now - 3 * HOUR, closesAt: now + closesInHours * HOUR, creatorId: players[0].id, players };
  };
  const rooms: Record<string, MRoom> = {};
  const add = (r: MRoom) => { rooms[r.code] = r; };
  add(make('indian-polity', 20, [['Meera', { score: 4, seconds: 58 }], ['Rohan', { score: 3, seconds: 71 }], ['Kabir', { playingAt: 2 }], ['Aisha', null]]));
  add(make('weather-and-climate', 2, [['Arjun', { score: 3, seconds: 64 }], ['Priya', { score: 2, seconds: 80 }]]));
  add(make('national-movement-basics', 70, [['Sana', { score: 4, seconds: 49 }]]));
  return { rooms };
}
