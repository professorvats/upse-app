# UPSC quiz backend

Requires Node.js 24 or later. From this directory:

```sh
npm ci
npm start
```

The API listens on `http://127.0.0.1:3000`. `GET /health` returns the health status. Run `npm test` for the solo and multiplayer integration tests, or `npm run dev` for watch mode.

Copy `.env.example` to `.env` to customize the port, host, SQLite path, or allowed browser origins. If the frontend runs on port 3000, set the API's `PORT` to 3001 and point the client there. Local quiz state persists in `data/quiz.sqlite`. Two original starter quizzes are in [quizzes.js](src/quizzes.js). New rooms take a snapshot of their quiz so existing games survive question edits.

The [API contract](../docs/quiz-api.md) covers the room lifecycle and response shapes. The MVP uses room-based guest tokens, HTTP polling, and one API instance with a local SQLite file. It ships for local development. A shared deployment needs a persistent volume, HTTPS, and the deployed frontend origin in `FRONTEND_ORIGINS`.
