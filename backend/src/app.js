import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { createStore } from './store.js';
import { quizzes, quizSummary } from './quizzes.js';

function object(properties) {
  return { type: 'object', required: Object.keys(properties), additionalProperties: false, properties };
}

const name = { type: 'string', maxLength: 32, pattern: '\\S' };
const identifier = { type: 'string', pattern: '^[a-z0-9-]{1,64}$' };
const params = object({ code: { type: 'string', pattern: '^[A-HJ-NP-Za-hj-np-z2-9]{6}$' } });
const questionBody = { questionId: identifier };
const admissionLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };

const localhostOrigins = [
  'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000',
];

export function buildApp({ filename = ':memory:', now = Date.now, origins = localhostOrigins, logger = false } = {}) {
  const app = Fastify({
    logger,
    bodyLimit: 4096,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const store = createStore(filename, now);
  app.addHook('onClose', () => store.close());
  app.register(cors, { origin: origins, methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'Authorization'] });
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
    api.get('/quizzes', async () => ({ quizzes: quizzes.map(quizSummary) }));
    api.post('/rooms', {
      schema: { body: object({ quizId: identifier, name, mode: { type: 'string', enum: ['solo', 'multiplayer'] } }) },
      config: admissionLimit,
    }, async (request, reply) => {
      const quiz = quizzes.find(item => item.id === request.body.quizId);
      return reply.code(201).send(store.createRoom(quiz, request.body));
    });

    api.post('/rooms/:code/join', {
      schema: { params, body: object({ name }) }, config: admissionLimit,
    }, async (request, reply) => {
      return reply.code(201).send(store.join(request.params.code.toUpperCase(), request.body.name));
    });

    api.register(async function roomApi(room) {
      room.addHook('preHandler', async (request) => {
        request.roomCode = request.params.code.toUpperCase();
        request.playerToken = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1] ?? null;
      });
      room.decorateRequest('roomCode', '');
      room.decorateRequest('playerToken', null);

      room.get('/', { schema: { params } }, async request => {
        return store.read(request.roomCode, request.playerToken);
      });
      room.post('/start', { schema: { params } }, async request => {
        return store.start(request.roomCode, request.playerToken);
      });
      room.post('/answers', {
        schema: { params, body: object({ ...questionBody, optionId: identifier }) },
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
