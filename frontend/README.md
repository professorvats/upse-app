# Frontend

Build the client in this directory on `codex/frontend`. The [quiz API contract](../docs/quiz-api.md) describes the screens and requests needed for solo practice and multiplayer.

## Run it

React 18, Vite 5 and TypeScript. From this directory:

```sh
npm install
npm run dev
```

The app opens at `http://localhost:5173` and talks to the hosted API by default. Set `VITE_API_BASE` in `.env.local` to point it elsewhere (see `.env.example`). `npm run build` typechecks and builds to `dist/`.

To test multiplayer on one machine, open the room in a second tab or browser profile: each tab keeps its own guest token.

## Hosted API

Use `https://upsc-prep.2.24.61.239.nip.io/api/v1` as your API base URL. The backend runs on the VPS. Check availability at the [health endpoint](https://upsc-prep.2.24.61.239.nip.io/health).

Browse `GET /subjects`, then `GET /subjects/:subjectId/topics` and `GET /topics/:topicId/quizzes`. Use the [leaderboard contract](../docs/quiz-api.md#leaderboard) to save a guest profile across rooms and fetch rankings after a game finishes.

Browser requests are allowed from localhost and 127.0.0.1 on ports 3000, 5173, and 8081. If you deploy the frontend to a web host, share its origin so it can be added to the API's CORS allowlist.

To run the backend locally, use Node.js 24 or later and run `cd backend && npm ci && npm start` from this checkout. Set the client to `http://127.0.0.1:3000/api/v1`.

The hosted browser client uses the same-origin `/api/v1` path. Its Nginx container proxies those requests to the existing HTTPS API, so frontend deployments can leave the API's CORS allowlist alone. Local Vite development can use the API URL in `.env.example`.

Pick a subject and topic to browse quizzes and scoped rankings. Players can include a room in the leaderboard from the setup or join form. The browser stores the opt-in profile across games and the private room token in the current tab.

## Invite players to a live quiz

Choose **Host a room** to share a friend link or invite individuals from **Global players**. Hosts can also list a room publicly at setup. Players who want invitations enter a name on the home screen and choose **Receive quiz invites**. Keep that screen open for incoming invitations. Human players may join any time before the room finishes. Riya and Arjun are optional demo opponents.
