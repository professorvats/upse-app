#!/usr/bin/env node
// Seeds demo data on the quiz API: sample players, open (public) self-paced rooms,
// finished attempts with realistic answer times, a few players mid-quiz and a few
// who joined but haven't started. Finished attempts also fill the leaderboards.
//
//   node frontend/scripts/seed-demo.mjs                 # hosted API
//   API_BASE=http://127.0.0.1:3000/api/v1 node frontend/scripts/seed-demo.mjs
//
// Rooms stay open for up to 7 days, so rerun it before a demo if they have expired.
// Run from the repository root: it reads the answer key from backend/src/quizzes.js.

import { practiceQuestions } from '../../backend/src/practice-bank.js';
import { quizzes } from '../../backend/src/quizzes.js';

const BASE = process.env.API_BASE ?? 'https://upsc-prep.2.24.61.239.nip.io/api/v1';
const FAST = process.env.FAST === '1'; // skip the human-like pauses (times will look instant)

const call = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data.message ?? ''}`);
  return data;
};
const sleep = ms => new Promise(r => setTimeout(r, FAST ? 0 : ms));
const between = (a, b) => a + Math.random() * (b - a);

// skill = chance of answering correctly; pace = seconds per answer (min, max)
const PEOPLE = {
  Meera: { skill: 0.95, pace: [3, 7] }, Rohan: { skill: 0.75, pace: [5, 11] }, Kabir: { skill: 0.55, pace: [6, 14] },
  Aisha: { skill: 0.85, pace: [4, 9] }, Vikram: { skill: 0.7, pace: [3, 8] }, Sana: { skill: 0.9, pace: [4, 8] },
  Priya: { skill: 0.6, pace: [7, 15] }, Arnav: { skill: 0.8, pace: [5, 10] }, Isha: { skill: 0.65, pace: [6, 12] },
  Dev: { skill: 0.5, pace: [4, 9] }, Nandini: { skill: 0.88, pace: [5, 9] }, Farhan: { skill: 0.72, pace: [4, 10] },
  Kavya: { skill: 0.8, pace: [6, 11] }, Yash: { skill: 0.58, pace: [3, 7] },
};

// [quizId, creator, hours open, finishers, still playing, not started]
const ROOMS = [
  ['indian-polity', 'Meera', 168, ['Rohan', 'Aisha', 'Sana', 'Dev', 'Kavya'], ['Kabir'], ['Yash']],
  ['indian-geography', 'Vikram', 72, ['Priya', 'Arnav', 'Nandini'], ['Isha'], []],
  ['weather-and-climate', 'Sana', 24, ['Meera', 'Farhan', 'Kabir', 'Yash'], [], ['Dev']],
  ['national-movement-basics', 'Aisha', 168, ['Rohan', 'Kavya', 'Vikram', 'Isha', 'Nandini', 'Priya'], ['Farhan'], []],
  ['inflation-and-money', 'Arnav', 72, ['Meera', 'Dev', 'Yash'], [], ['Sana']],
  ['ecology-basics', 'Nandini', 168, ['Aisha', 'Kabir', 'Farhan', 'Isha'], ['Rohan'], []],
  ['human-biology-basics', 'Kavya', 24, ['Vikram', 'Priya', 'Sana'], [], ['Arnav']],
  ['indian-parliament', 'Farhan', 168, ['Meera', 'Nandini', 'Dev', 'Yash', 'Aisha'], [], ['Kabir']],
];

const answerKey = new Map([
  ...quizzes.flatMap(quiz => quiz.questions.map(q => [q.id, q.correctOptionId])),
  ...practiceQuestions.map(q => [q.id, String(q.answer + 1)]),
]);

async function play(code, token, person, stopAfter = Infinity) {
  let room = await call(`/rooms/${code}/start`, { method: 'POST', token });
  let answered = 0;
  while (room.you.attempt === 'playing' && answered < stopAfter) {
    const q = room.question;
    await sleep(between(...person.pace) * 1000);
    const right = answerKey.get(q.id);
    const wrong = q.options.map(o => o.id).filter(id => id !== right);
    const pick = right && Math.random() < person.skill ? right : wrong[Math.floor(Math.random() * wrong.length)];
    room = await call(`/rooms/${code}/answers`, { method: 'POST', token, body: { questionId: q.id, optionId: pick } });
    answered += 1;
    if (answered >= stopAfter) break;
    await sleep(between(1, 3) * 1000); // reading the explanation
    room = await call(`/rooms/${code}/advance`, { method: 'POST', token, body: { questionId: q.id } });
  }
  return room;
}

console.log(`Seeding demo data on ${BASE}`);
const known = new Map(quizzes.map(q => [q.id, q]));
const profiles = {};
for (const name of Object.keys(PEOPLE)) {
  profiles[name] = await call('/profiles', { method: 'POST', body: { name } });
}
console.log(`Created ${Object.keys(profiles).length} players`);

const jobs = ROOMS.filter(([quizId]) => known.has(quizId)).map(async ([quizId, creator, hours, finishers, playing, idle]) => {
  const publishedCount = known.get(quizId).questions.length;
  const { token, room } = await call('/rooms', {
    method: 'POST',
    body: {
      quizId, profileToken: profiles[creator].token, durationHours: hours, visibility: 'public', demoPlayers: false,
      ...(publishedCount < 10 ? { questionCount: 10 } : {}),
    },
  });
  const code = room.code;
  const joined = {};
  for (const name of [...finishers, ...playing, ...idle]) {
    joined[name] = (await call(`/rooms/${code}/join`, { method: 'POST', body: { profileToken: profiles[name].token } })).token;
  }
  await Promise.all([
    play(code, token, PEOPLE[creator]),
    ...finishers.map(n => play(code, joined[n], PEOPLE[n])),
    ...playing.map(n => play(code, joined[n], PEOPLE[n], 1 + Math.floor(Math.random() * 2))),
  ]);
  const view = await call(`/rooms/${code}`, { token });
  const top = view.standings?.finished?.[0];
  console.log(`  ${code}  ${quizId.padEnd(26)} ${view.players.length} players · top ${top ? `${top.name} ${top.score}/${view.result.maxScore}` : '-'} · open ${hours} h`);
});

await Promise.all(jobs);
const listed = await call('/rooms/public?pace=self&limit=50');
const board = await call('/leaderboard');
console.log(`Done. ${listed.rooms.length} open rooms listed; global leaderboard has ${board.entries.length} players.`);
