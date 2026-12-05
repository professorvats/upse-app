# UPSC Prep backend handoff

The first release will support two ways to play the same UPSC quiz. A learner can practice solo or host a timed room that other learners join with a code. The frontend can build against the [quiz API contract](quiz-api.md) while the backend is being implemented.

## Backend design

The planned stack is Node.js 24+, Fastify, and SQLite in `backend/`. The backend owns the quiz catalog, room membership, question timers, accepted answers, and scores. SQLite keeps room state on disk for local development and a single API instance. Players enter with a display name. Creating or joining a room returns a guest bearer token scoped to that room and player.

In multiplayer, the host shares the room code and starts the game once at least two players have joined. Rooms support up to eight players. In solo practice, the learner also acts as host. Every player sees the same sequence of questions. A round closes when everyone answers or the 30-second server deadline passes. Each player can lock one choice per round. At close, the API reveals the correct choice and explanation and awards one point per correct answer. The host advances to the next round. After the last round, the API returns the scoreboard and each player's own answer review.

## Frontend integration

| Screen | What to call and render |
| --- | --- |
| Quiz picker | `GET /quizzes` for quiz titles, subjects, and question counts. |
| Create or join | `POST /rooms` with `{ quizId, name, mode }` or `POST /rooms/:code/join` with `{ name }`. Keep the returned token private. |
| Lobby | Poll `GET /rooms/:code` about once a second. Show the code and player list. The host uses `POST /rooms/:code/start`. |
| Active round | Render the question, options, and answer status from room state. Initialize the local countdown from `deadlineAt - serverTime`. Send `{ questionId, optionId }` to `POST /rooms/:code/answers`. Keep polling while the round is visible. |
| Round review | Show `reveal` when the round closes. Enable Next for the host when `roundClosed` is true. Send `{ questionId }` to `POST /rooms/:code/advance`. |
| Results | Stop polling when `status` is `finished`. Render the scores and the player's `review`. |

Send `Authorization: Bearer <token>` on room requests after create or join. Use the latest room state after each successful request and show the API's `message` when a request fails. For a two-player test, use separate browser profiles or sessions so each player keeps a separate token.

## How to collaborate

After accepting the GitHub invite, clone the frontend branch and make client changes under `frontend/`.

```sh
git clone --branch codex/frontend https://github.com/professorvats/upse-app.git
cd upse-app
```

Push frontend changes to `codex/frontend` and open a pull request into `main`. Leave API questions on the handoff PR so both developers can refer to the same discussion.

Once `codex/backend` is published, run these commands from the repository root to start the API alongside your frontend checkout.

```sh
git fetch origin
git worktree add --detach ../upse-backend origin/codex/backend
cd ../upse-backend/backend
npm ci
npm start
```

Use `http://127.0.0.1:3000/api/v1` as the local API base URL. For a physical device, use a development host the device can reach.
