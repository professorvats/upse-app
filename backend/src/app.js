import { accountRoutes } from './accounts.js';
import { practiceNames, practiceId, withDemoScores } from './demo-leaderboard.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { createDatabase } from './database.js';
import { createStore } from './store.js';
import { bankCoverage } from './coverage.js';
import { createLibrary } from './library.js';
import { readCache } from './read-cache.js';
import { createContent } from './content.js';

function object(properties, required = Object.keys(properties)) {
  return { type: 'object', required, additionalProperties: false, properties };
}

const questionCount = { type: 'integer', minimum: 0, maximum: 120 };
const name = { type: 'string', maxLength: 32, pattern: '\\S' };
const identifier = { type: 'string', pattern: '^[a-z0-9-]{1,64}$' };
const params = object({ code: { type: 'string', pattern: '^[A-HJ-NP-Za-hj-np-z2-9]{6}$' } });
const visibility = { type: 'string', enum: ['public', 'private'] };
const questionBody = { questionId: identifier };
const admissionLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };
const playerBody = { name, profileToken: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' } };
const quizPage = {
  limit: { type: 'string', pattern: '^(?:[1-9]|[1-4][0-9]|50)$' },
  offset: { type: 'string', pattern: '^(?:0|[1-9][0-9]{0,8})$' },
};

const leaderboardQuery = object({ subjectId: identifier, topicId: identifier, quizId: identifier,
  period: { enum: ['weekly', 'monthly'] }, includeDemo: { enum: ['true', 'false'] }, ...quizPage }, []);

const libraryScope = {
  subjectId: identifier, topicId: identifier, sourceId: identifier, chapterId: identifier,
  classLevel: { enum: ['6', '7', '8', '9', '10', '11', '12'] },
  search: { type: 'string', maxLength: 100 },
};

function quizList(quizzes, { limit, offset }) {
  if (limit === undefined && offset === undefined) return { quizzes };
  const start = Number(offset ?? 0);
  return { quizzes: quizzes.slice(start, start + Number(limit ?? 24)), total: quizzes.length };
}

function bearer(request) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1] ?? null;
}

const localhostOrigins = [
  'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000',
];

export function buildApp({
  filename = ':memory:', databaseUrl, now = Date.now, origins = localhostOrigins, logger = false, trustProxy = false,
} = {}) {
  const app = Fastify({
    logger,
    trustProxy,
    bodyLimit: 4096,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const database = createDatabase({
    filename, databaseUrl, onError: error => app.log.warn({ code: error.code }, 'Database connection closed'),
  });
  const store = createStore(database, now);
  const content = createContent(database, now);
  const libraryPage = createLibrary(database, now);
  const rankings = readCache({ now, ttl: 10_000, max: 48 });
  app.addHook('onReady', async () => database.init(content.seed));
  app.addHook('onClose', async () => database.close());
  app.register(cors, { origin: origins, methods: ['GET', 'POST', 'PATCH'], allowedHeaders: ['Content-Type', 'Authorization'] });
  app.register(rateLimit, { global: false });
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    reply.code(status).send({
      message: status === 500 ? 'Internal server error.' : error.message,
    });
  });

  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/ready', async (request, reply) => {
    try {
      await database.transaction('read', db => db.get('SELECT 1'));
      return { status: 'ready' };
    } catch (error) {
      request.log.warn({ code: error.code }, 'Database readiness check failed');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });
  app.register(async function quizApi(api) {
    accountRoutes(api, database, bearer, admissionLimit, store);
    api.get('/practice', () => content.practiceOptions());
    api.post('/practice', { schema: { body: object({
      profileToken: playerBody.profileToken, minutes: { type: 'integer', minimum: 2, maximum: 1440 }, questionCount,
      practiceOpponents: { type: 'boolean' }, practiceOpponentId: { enum: practiceNames.map(practiceId) },
    }, ['profileToken']), attachValidation: true }, config: admissionLimit }, async (request, reply) => {
      const { minutes, questionCount, profileToken, practiceOpponents, practiceOpponentId } = request.body ?? {};
      if (request.validationError || (minutes === undefined) === (questionCount === undefined)) {
        return reply.code(400).send({ message: 'Choose a question count or session duration.' });
      }
      if (practiceOpponentId && !practiceOpponents) {
        return reply.code(400).send({ message: 'A simulated opponent requires a practice challenge.' });
      }
      return reply.code(201).send(await store.createRoom(undefined, {
        mode: practiceOpponents ? 'multiplayer' : 'solo', visibility: 'private', durationHours: 24,
        profileToken, sessionMinutes: minutes, questionCount, practiceOpponents, practiceOpponentId, demoPlayers: practiceOpponents && !practiceOpponentId,
        start: Boolean(practiceOpponents),
      }));
    });
    api.get('/practice/capacity', { schema: { querystring: object({ quizId: identifier }, []) } }, async ({ query }, reply) => {
      const result = await content.practiceCapacity(query.quizId);
      return result ?? reply.code(404).send({ message: 'Quiz not found.' });
    });
    api.get('/daily-practice', () => content.dailyPractice());
    api.get('/admin/coverage', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
      () => bankCoverage(database));
    api.get('/library', { schema: { querystring: object({ ...libraryScope, ...quizPage, view: { const: 'topics' } }, []) } },
      async ({ query }) => libraryPage(query.view ? [] : await content.quizzes(), query));
    api.post('/library/curated', { schema: { body: object({
      scope: object(libraryScope, []), profileToken: playerBody.profileToken,
      mode: { enum: ['solo', 'multiplayer'] }, visibility,
      questionCount: { type: 'integer', minimum: 0, maximum: 120 },
    }) }, config: admissionLimit }, async ({ body }, reply) => {
      if (body.mode === 'solo' && body.visibility !== 'private') {
        return reply.code(400).send({ message: 'Solo quizzes are private.' });
      }
      const { scope, ...player } = body;
      return reply.code(201).send(await store.createRoom(undefined, {
        ...player, durationHours: 24, start: player.mode === 'solo',
      }, scope));
    });
    api.get('/warmup', { schema: { querystring: object({ after: identifier }, []) } }, async request => ({
      question: await content.warmup(request.query.after),
    }));
    api.post('/warmup/answer', { schema: { body: object({ questionId: identifier, optionId: identifier }) }, config: admissionLimit },
      request => content.answerWarmup(request.body.questionId, request.body.optionId));
    api.get('/subjects', async () => ({ subjects: await content.subjects() }));
    api.get('/subjects/:subjectId/topics', { schema: { params: object({ subjectId: identifier }) } }, async (request, reply) => {
      const topics = await content.topicsOf(request.params.subjectId);
      if (!topics) return reply.code(404).send({ message: 'Subject not found.' });
      return { topics };
    });
    api.get('/topics/:topicId/quizzes', { schema: {
      params: object({ topicId: identifier }), querystring: object(quizPage, []),
    } }, async (request, reply) => {
      const { topicId } = request.params;
      if (!await content.known({ topicId })) return reply.code(404).send({ message: 'Topic not found.' });
      return quizList(await content.quizzes({ topicId }), request.query);
    });
    api.get('/quizzes', { schema: { querystring: object({
      subjectId: identifier, topicId: identifier, classLevel: { enum: ['6', '7', '8', '9', '10', '11', '12'] },
      search: { type: 'string', maxLength: 100 }, ...quizPage,
    }, []) } }, async ({ query }) => {
      const quizzes = await content.quizzes(query);
      const term = query.search?.trim().toLowerCase();
      return quizList(term ? quizzes.filter(quiz => quiz.title.toLowerCase().includes(term)) : quizzes, query);
    });
    api.get('/quizzes/:quizId', { schema: { params: object({ quizId: identifier }) } }, async (request, reply) => {
      const quiz = await content.quiz(request.params.quizId);
      if (!quiz) return reply.code(404).send({ message: 'Quiz not found.' });
      return { quiz };
    });
    api.get('/leaderboard', { schema: { querystring: leaderboardQuery } }, async (request, reply) => {
      const { subjectId, topicId, quizId, period, includeDemo, limit: pageLimit, offset: pageOffset } = request.query;
      const scope = { subjectId, topicId, quizId, period };
      if (!await content.known(scope)) {
        return reply.code(404).send({ message: 'Leaderboard scope not found.' });
      }
      const fetchPage = async () => {
        const quizIds = (await content.quizzes(scope)).map(quiz => quiz.id);
        const since = period ? now() - (period === 'weekly' ? 7 : 30) * 86_400_000 : undefined;
        const demos = !period && includeDemo === 'true';
        if (pageLimit === undefined && pageOffset === undefined) {
          const entries = await store.leaderboard(quizIds, since);
          return { scope, entries: demos ? withDemoScores(entries, quizIds) : entries };
        }
        const limit = Number(pageLimit ?? 20);
        const offset = Number(pageOffset ?? 0);
        const rows = demos
          ? withDemoScores(await store.leaderboard(quizIds, since), quizIds).slice(offset, offset + limit + 1)
          : await store.leaderboard(quizIds, since, limit + 1, offset);
        return { scope, entries: rows.slice(0, limit), next: rows.length > limit ? offset + limit : null };
      };
      return pageLimit === undefined && pageOffset === undefined ? fetchPage()
        : rankings(JSON.stringify([scope, includeDemo, pageLimit, pageOffset]), fetchPage);
    });
    api.post('/profiles', { schema: { body: object({ name }) }, config: admissionLimit }, async (request, reply) => {
      return reply.code(201).send(await store.createProfile(request.body.name));
    });
    api.patch('/profiles/me', { schema: { body: object({ name }) }, config: admissionLimit }, async request => ({
      profile: await store.renameProfile(bearer(request), request.body.name),
    }));
    api.get('/profiles/progress', request => store.progress(bearer(request)));
    api.get('/profiles/history', { schema: { querystring: object(quizPage, []) } }, async request => {
      const limit = Number(request.query.limit ?? 100);
      const offset = Number(request.query.offset ?? 0);
      const entries = await store.history(bearer(request), limit + 1, offset);
      return { entries: entries.slice(0, limit), next: entries.length > limit ? offset + limit : null };
    });
    api.get('/profiles/rooms', { schema: { querystring: object({ subjectId: identifier }, []) } }, async request => ({
      rooms: await store.createdRooms(request.query, bearer(request)),
    }));
    api.get('/rooms/public', { schema: { querystring: object({
      pace: { enum: ['self', 'live'] }, subjectId: identifier, quizId: identifier,
      feed: { const: 'home' }, ...quizPage,
    }, []) } }, async request => {
      const filter = request.query;
      if (filter.pace === 'live' || !Object.keys(filter).length) return { rooms: await store.publicRooms() };
      return { selfPaced: true, rooms: await store.challenges(filter, bearer(request)) };
    });
    api.post('/global/presence', {
      schema: { body: object({ available: { type: 'boolean' } }) }, config: admissionLimit,
    }, request => store.presence(bearer(request), request.body.available));

    api.post('/rooms', {
      schema: {
        body: { oneOf: [object({
          quizId: identifier,
          mode: { type: 'string', enum: ['solo', 'multiplayer'] },
          visibility: { type: 'string', enum: ['public', 'private'] },
          demoPlayers: { type: 'boolean' },
          ...playerBody,
        }, ['quizId', 'mode', 'name']), object({
          quizId: identifier, questionCount, mode: { const: 'solo' }, profileToken: playerBody.profileToken, visibility, demoPlayers: { type: 'boolean' },
          durationHours: { type: 'integer', enum: [1, 24, 72, 168] },
        }, ['profileToken', 'durationHours', 'visibility'])] },
      },
      config: admissionLimit,
    }, async (request, reply) => {
      return reply.code(201).send(await store.createRoom(request.body.quizId, request.body));
    });

    api.post('/rooms/:code/join', {
      schema: { params, body: { anyOf: [object(playerBody, ['name']), object({ profileToken: playerBody.profileToken, start: { type: 'boolean' } }, ['profileToken'])] } }, config: admissionLimit,
    }, async (request, reply) => {
      return reply.code(201).send(await store.join(request.params.code.toUpperCase(), request.body));
    });

    api.register(async function roomApi(room) {
      room.addHook('preHandler', async (request) => {
        request.roomCode = request.params.code.toUpperCase();
        request.playerToken = bearer(request);
      });
      room.decorateRequest('roomCode', '');
      room.decorateRequest('playerToken', null);

      room.get('/global-players', { schema: { params } }, async request => ({
        players: await store.globalPlayers(request.roomCode, request.playerToken),
      }));
      room.post('/invites', {
        schema: { params, body: object({ profileId: { anyOf: [{ type: 'string', format: 'uuid' }, { enum: practiceNames.map(practiceId) }] } }) }, config: admissionLimit,
      }, request => store.invite(request.roomCode, request.playerToken, request.body.profileId));
      room.get('/', { schema: { params } }, async request => {
        return store.read(request.roomCode, request.playerToken);
      });
      room.patch('/', { schema: { params, body: object({ visibility, questionCount: { type: 'integer', minimum: -1, maximum: 120 }, quizId: { anyOf: [identifier, { const: '' }] }, demoPlayers: { type: 'boolean' }, durationHours: { type: 'integer', enum: [1,24,72,168] } }, ['visibility']) } }, request =>
        store.manage(request.roomCode, request.playerToken, 'visibility', request.body));
      room.post('/close', { schema: { params } }, request =>
        store.manage(request.roomCode, request.playerToken, 'close'));
      room.post('/start', { schema: { params } }, async request => {
        return store.start(request.roomCode, request.playerToken);
      });
      room.post('/answers', {
        schema: { params, body: object({ ...questionBody, optionId: identifier, autoAdvance: { type: 'boolean' } }, ['questionId', 'optionId']) },
      }, async request => {
        return store.answer(request.roomCode, request.playerToken, request.body);
      });
      room.post('/advance', {
        schema: { params, body: object(questionBody) },
      }, async request => {
        return store.advance(request.roomCode, request.playerToken, request.body.questionId);
      });
    }, { prefix: '/rooms/:code' });
  }, { prefix: '/api/v1' });

  return app;
}
