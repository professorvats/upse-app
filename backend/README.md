# UPSC quiz backend

Requires Node.js 24 or later. From this directory:

```sh
npm ci
npm start
```

The API listens on `http://127.0.0.1:3000`. `GET /health` returns the health status. Run `npm test` for the catalog, scoring, and leaderboard integration tests, or `npm run dev` for watch mode.

Copy `.env.example` to `.env` to customize the port, host, storage, or allowed browser origins. If the frontend runs on port 3000, set the API's `PORT` to 3001 and point the client there. Local development defaults to `data/quiz.sqlite`. The hosted service stores rooms, profiles, and leaderboard best scores in Neon PostgreSQL. New rooms take a snapshot of their quiz so existing games survive question edits.

The [API contract](../docs/quiz-api.md) covers catalog navigation, room scoring, and leaderboards. The [catalog](src/catalog.js) and [quiz bank](src/quizzes.js) contain six subjects, eight topics, and 32 original starter questions. The categories follow the relevant [UPSC Prelims syllabus](https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf#page=32). UPSC also publishes [previous papers](https://www.upsc.gov.in/exam-documents/question-papers/) as a separate source for future catalog work.

## Hosted API

The stable base URL is `https://upsc-prep.2.24.61.239.nip.io/api/v1`. The [public health endpoint](https://upsc-prep.2.24.61.239.nip.io/health) is independent of any development machine.

The Dokploy service builds [compose.yaml](compose.yaml) from a pinned Git revision on the VPS. Its `DATABASE_URL` secret uses the pooled Neon connection, and its Domains tab routes the existing hostname through Traefik. Retain the original SQLite volume for recovery. Set `UPSC_FRONTEND_ORIGINS` to the full comma-separated allowlist when adding a hosted browser client. The defaults support local development on ports 3000, 5173, and 8081.

## Neon and local verification

Run `neon deploy` from the project root after linking the intended project and branch. The CLI writes its environment values to the ignored `.env.local` file. From the project root, install dependencies and validate the API:

```sh
npm ci
npm --prefix backend ci
npm run build
npm start
```

Use a development branch for write tests. Set `TEST_DATABASE_URL` to a direct PostgreSQL connection on that branch to enable the migration and concurrency test. The test creates a temporary schema.

For a SQLite cutover, pause the API and take a consistent snapshot. Use the direct Neon connection for this one-time import:

```sh
DATABASE_URL="$DATABASE_URL_UNPOOLED" node backend/src/migrate-sqlite.js /path/to/quiz.sqlite
```

The importer copies the question bank, syllabus, sources, quiz memberships, pipeline history, rooms and accounts. It requires empty destination tables and checks row counts before committing. Verify the catalog against the source snapshot before switching API traffic. Existing room and profile tokens continue to work after import.
