# UPSC quiz backend

Requires Node.js 24 or later. From this directory:

```sh
npm ci
npm start
```

The API listens on `http://127.0.0.1:3000`. `GET /health` returns the health status. Run `npm test` for the catalog, scoring, and leaderboard integration tests, or `npm run dev` for watch mode.

Copy `.env.example` to `.env` to customize the port, host, SQLite path, or allowed browser origins. If the frontend runs on port 3000, set the API's `PORT` to 3001 and point the client there. Rooms, profiles, and leaderboard best scores persist in `data/quiz.sqlite`. New rooms take a snapshot of their quiz so existing games survive question edits.

The [API contract](../docs/quiz-api.md) covers catalog navigation, room scoring, and leaderboards. The [catalog](src/catalog.js) and [quiz bank](src/quizzes.js) contain six subjects, eight topics, and 32 original starter questions. The categories follow the relevant [UPSC Prelims syllabus](https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf#page=32). UPSC also publishes [previous papers](https://www.upsc.gov.in/exam-documents/question-papers/) as a separate source for future catalog work.

## Hosted API

The stable base URL is `https://upsc-prep.2.24.61.239.nip.io/api/v1`. The [public health endpoint](https://upsc-prep.2.24.61.239.nip.io/health) is independent of any development machine.

The VPS deployment uses [compose.yaml](compose.yaml), on the existing Traefik network. Copy the `backend/` directory from the desired Git revision into its release directory on the VPS. From that directory:

```sh
export UPSC_API_HOST=upsc-prep.2.24.61.239.nip.io
export UPSC_API_REVISION=your-git-revision
docker compose up -d --build --wait
```

Keep the Compose project name and its `quiz-data` volume for subsequent releases, including when deploying through Dokploy. The API creates the profile and leaderboard tables on startup and preserves existing rooms. Set `UPSC_FRONTEND_ORIGINS` to the full comma-separated allowlist when adding a hosted browser client. The defaults support local development on ports 3000, 5173, and 8081.
