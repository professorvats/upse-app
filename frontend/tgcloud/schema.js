import { table, integer, text, index } from 'sdk/db';

export const profiles = table('quiz_profiles', {
  id: text().primaryKey(),
  telegram: text().notNull().unique(),
  name: text().notNull(),
  availableUntil: integer('available_until').notNull().default(0),
});

export const rooms = table(
  'quiz_rooms',
  {
    code: text().primaryKey(),
    owner: text().notNull(),
    closes: integer().notNull(),
    quiz: text().notNull(), // Frozen questions and answer keys, visible only to the endpoint.
    state: text().notNull(), // Members, invitations, settings, and attempts.
    revision: integer().notNull().default(0),
  },
  (t) => ({
    closing: index('quiz_rooms_closing').on(t.closes),
    creator: index('quiz_rooms_creator').on(t.owner),
  }),
);
