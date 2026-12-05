# Frontend

Build the client in this directory on `codex/frontend`. The [quiz API contract](../docs/quiz-api.md) describes the screens and requests needed for solo practice and multiplayer.

## Run it

React 18, Vite 8 and TypeScript. From this directory:

```sh
npm install
npm run dev
```

The app opens at `http://localhost:5173` and talks to the hosted API by default. Set `VITE_API_BASE` in `.env.local` to point it elsewhere (see `.env.example`). `npm run build` typechecks and builds to `dist/`.


## Hosted API

Use `https://upsc-prep.2.24.61.239.nip.io/api/v1` as your API base URL. The backend runs on the VPS. Check availability at the [health endpoint](https://upsc-prep.2.24.61.239.nip.io/health).

Browse `GET /subjects`, then `GET /subjects/:subjectId/topics` and `GET /topics/:topicId/quizzes`. Use the [leaderboard contract](../docs/quiz-api.md#leaderboard) to save a guest profile across rooms and fetch rankings after a game finishes.

Browser requests are allowed from localhost and 127.0.0.1 on ports 3000, 5173, and 8081. If you deploy the frontend to a web host, share its origin so it can be added to the API's CORS allowlist.

To run the backend locally, use Node.js 24 or later and run `cd backend && npm ci && npm start` from this checkout. Set the client to `http://127.0.0.1:3000/api/v1`.

The hosted browser client uses the same-origin `/api/v1` path. Its Nginx container proxies those requests to the existing HTTPS API, so frontend deployments can leave the API's CORS allowlist alone. Local Vite development can use the API URL in `.env.example`.

## Self-paced rooms

The app follows [docs/self-paced-rooms.md](../docs/self-paced-rooms.md). Every room is a shared challenge: each player plays the whole quiz at their own pace, with 30 seconds per question, and sees the room's live standings when they finish. Rooms are invite only (code or link) or open to everyone (listed under **Open rooms**). The creator chooses that, and how long the room stays open, when creating it, and can switch who can join later.

Flow: **Home** (open rooms, quizzes, join with a code, leaderboard) → **Quiz page** (open rooms for that quiz, or start a room) → **Room** (invite, start when ready) → questions (answer and explanation straight after each one) → **Results** (room standings and your answer review). The player's name is asked once and kept as a guest profile in `localStorage`. Room tokens are kept per tab in `sessionStorage`.

Production rooms use the hosted API and Neon. A joining player can select **Start quiz** immediately, finish independently, and revisit their result while the room is still accepting players. Hosts can use the global-player invitation panel before, during, or after their own attempt. Practice opponents are optional at creation. For an explicit local development demo, run Vite with `VITE_ROOMS=mock`.

## Demo data

`node frontend/scripts/seed-demo.mjs` (from the repository root) fills the API with sample players and open rooms. Players finish at human speed with varied scores, a few are mid-quiz and a few haven't started, so the open-rooms list, room standings and leaderboards all have content. It takes about three minutes. Set `FAST=1` to skip the pauses, or `API_BASE` to seed a local backend. Seeded rooms stay open for up to 7 days, so rerun it before a demo.

## Layout

On desktop (at least 900 × 640), each screen fits the window: the two columns fill the height and end level, and long lists (open rooms, quizzes, leaderboards, players, standings, answer review) scroll inside their cards. Smaller screens scroll as normal pages.
