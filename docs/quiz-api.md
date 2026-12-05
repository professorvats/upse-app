# Quiz API

Hosted base URL: `https://upsc-prep.2.24.61.239.nip.io/api/v1`. Local base URL: `http://127.0.0.1:3000/api/v1`. Requests with a body use `Content-Type: application/json`. Room creation and joining issue a room-scoped guest token. Keep the caller's token private and pass it as `Authorization: Bearer <token>` for subsequent room requests.

| Method and path | JSON body | Response |
| --- | --- | --- |
| `GET /quizzes` | | `{ quizzes: [{ id, title, subject, questionCount }] }` |
| `POST /rooms` | `{ quizId, name, mode }` | 201, `{ token, room }`. Mode is `solo` or `multiplayer`. |
| `POST /rooms/:code/join` | `{ name }` | 201, `{ token, room }`. Multiplayer lobby only. |
| `GET /rooms/:code` | | Room state for the authenticated player |
| `POST /rooms/:code/start` | | Room state. Host only. Multiplayer requires at least two players. |
| `POST /rooms/:code/answers` | `{ questionId, optionId }` | Room state. First choice locks. Retrying the same choice for the current round returns its state. |
| `POST /rooms/:code/advance` | `{ questionId }` | Room state. Host only, once everyone answers or time runs out. |

Room state fields:

- `code`, `mode`, `status` (`lobby`, `active`, or `finished`), `quiz` (catalog entry).
- `you: { id, isHost, selectedOptionId }` and `players: [{ id, name, score, hasAnswered }]`. Players are ordered by score. Each correct answer earns one point.
- `serverTime` and `deadlineAt` are Unix milliseconds. The deadline is null outside an active round. Use their difference to initialize the local countdown.
- `question` is null outside an active round. Otherwise it contains `{ id, number, prompt, options: [{ id, text }] }`. Question numbers start at 1.
- `roundClosed` is true when the active round ends. `reveal` is null during an open round, then contains `{ correctOptionId, explanation }` until the host advances.
- `review` is null until the game finishes, then contains all questions with `correctOptionId`, `explanation`, and the caller's `selectedOptionId`.

Use quiz catalog → create or join → lobby → start → questions → results. In solo mode, the player is also the host. In multiplayer, share the room code and poll room state about once a second while the lobby or round is visible. Enable **Next** for the host when `roundClosed` is true. Answers close after 30 seconds or when everyone answers. Rooms support up to eight players. Room APIs return errors as `{ message }`, with the HTTP status indicating validation, authorization, or game-state conflicts.
