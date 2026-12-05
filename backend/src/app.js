import { practiceNames, practiceId, withDemoScores } from './demo-leaderboard.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { quizSummary, subjects, topics } from './catalog.js';
import { createDatabase } from './database.js';
import { createStore } from './store.js';
import { quizzes } from './quizzes.js';

function object(properties, required = Object.keys(properties)) {
  return { type: 'object', required, additionalProperties: false, properties };
}

const name = { type: 'string', maxLength: 32, pattern: '\\S' };
const identifier = { type: 'string', pattern: '^[a-z0-9-]{1,64}$' };
const params = object({ code: { type: 'string', pattern: '^[A-HJ-NP-Za-hj-np-z2-9]{6}$' } });
const visibility = { type: 'string', enum: ['public', 'private'] };
const questionBody = { questionId: identifier };
const admissionLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };
const playerBody = { name, profileToken: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' } };
const scopeSchema = object({ subjectId: identifier, topicId: identifier, quizId: identifier, includeDemo: { enum: ['true', 'false'] } }, []);
const catalog = quizzes.map(quizSummary);

function bearer(request) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1] ?? null;
}

const localhostOrigins = [
  'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000',
];

export function buildApp({
  filename = ':memory:', databaseUrl, now = Date.now, origins = localhostOrigins, logger = false,
} = {}) {
  const app = Fastify({
    logger,
    bodyLimit: 4096,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const database = createDatabase({
    filename, databaseUrl, onError: error => app.log.warn({ code: error.code }, 'Database connection closed'),
  });
  const store = createStore(database, now);
  app.addHook('onReady', async () => database.init());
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
  app.register(async function quizApi(api) {
    api.get('/subjects', async () => ({
      subjects: subjects.map(subject => ({
        ...subject, topicCount: topics.filter(topic => topic.subjectId === subject.id).length,
      })),
    }));
    api.get('/subjects/:subjectId/topics', { schema: { params: object({ subjectId: identifier }) } }, async (request, reply) => {
      const { subjectId } = request.params;
      if (!subjects.some(subject => subject.id === subjectId)) return reply.code(404).send({ message: 'Subject not found.' });
      return {
        topics: topics.filter(topic => topic.subjectId === subjectId).map(topic => ({
          ...topic, quizCount: catalog.filter(quiz => quiz.topicId === topic.id).length,
        })),
      };
    });
    api.get('/topics/:topicId/quizzes', { schema: { params: object({ topicId: identifier }) } }, async (request, reply) => {
      const { topicId } = request.params;
      if (!topics.some(topic => topic.id === topicId)) return reply.code(404).send({ message: 'Topic not found.' });
      return { quizzes: catalog.filter(quiz => quiz.topicId === topicId) };
    });
    api.get('/quizzes', async () => ({ quizzes: catalog }));
    api.get('/quizzes/:quizId', { schema: { params: object({ quizId: identifier }) } }, async (request, reply) => {
      const quiz = catalog.find(item => item.id === request.params.quizId);
      if (!quiz) return reply.code(404).send({ message: 'Quiz not found.' });
      return { quiz };
    });
    api.get('/leaderboard', { schema: { querystring: scopeSchema } }, async (request, reply) => {
      const { subjectId, topicId, quizId, includeDemo } = request.query;
      if (
        (subjectId && !subjects.some(subject => subject.id === subjectId)) ||
        (topicId && !topics.some(topic => topic.id === topicId)) ||
        (quizId && !catalog.some(quiz => quiz.id === quizId))
      ) {
        return reply.code(404).send({ message: 'Leaderboard scope not found.' });
      }
      const quizIds = catalog.filter(quiz => (
        (!subjectId || quiz.subjectId === subjectId) &&
        (!topicId || quiz.topicId === topicId) &&
        (!quizId || quiz.id === quizId)
      )).map(quiz => quiz.id);
      const entries = await store.leaderboard(quizIds);
      return { scope: { subjectId, topicId, quizId }, entries: includeDemo === 'true' ? withDemoScores(entries, quizIds) : entries };
    });
    api.post('/profiles', { schema: { body: object({ name }) }, config: admissionLimit }, async (request, reply) => {
      return reply.code(201).send(await store.createProfile(request.body.name));
    });
    api.patch('/profiles/me', { schema: { body: object({ name }) }, config: admissionLimit }, async request => ({
      profile: await store.renameProfile(bearer(request), request.body.name),
    }));
    api.get('/profiles/history', async request => ({ entries: await store.history(bearer(request)) }));
    api.get('/profiles/rooms', { schema: { querystring: object({ subjectId: identifier }, []) } }, async request => ({
      rooms: await store.createdRooms(request.query, bearer(request)),
    }));
    api.get('/rooms/public', { schema: { querystring: object({
      pace: { enum: ['self', 'live'] }, subjectId: identifier, quizId: identifier,
      limit: { type: 'string', pattern: '^(?:[1-9]|[1-4][0-9]|50)$' },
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
          quizId: identifier, mode: { const: 'solo' }, profileToken: playerBody.profileToken, visibility, demoPlayers: { type: 'boolean' },
          durationHours: { type: 'integer', enum: [1, 24, 72, 168] },
        }, ['profileToken', 'durationHours', 'visibility'])] },
      },
      config: admissionLimit,
    }, async (request, reply) => {
      const quiz = quizzes.find(item => item.id === request.body.quizId);
      return reply.code(201).send(await store.createRoom(quiz, request.body));
    });

    api.post('/rooms/:code/join', {
      schema: { params, body: { anyOf: [object(playerBody, ['name']), object({ profileToken: playerBody.profileToken })] } }, config: admissionLimit,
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
      room.patch('/', { schema: { params, body: object({ visibility, quizId: { anyOf: [identifier, { const: '' }] }, demoPlayers: { type: 'boolean' }, durationHours: { type: 'integer', enum: [1,24,72,168] } }, ['visibility']) } }, request =>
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
