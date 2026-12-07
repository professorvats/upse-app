import { db, EndpointError } from 'sdk';
import { QuizError } from '../lib/catalog.js';
import { game } from '../lib/game.js';

export default async function (input, ctx) {
  try {
    return await game(db, input, ctx.initData?.user);
  } catch (error) {
    if (error instanceof QuizError) throw new EndpointError(error.message, { status: error.status });
    throw error;
  }
}
