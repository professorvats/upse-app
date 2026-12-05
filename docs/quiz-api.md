# Quiz API

Hosted base URL: `https://upsc-prep.2.24.61.239.nip.io/api/v1`. Local base URL: `http://127.0.0.1:3000/api/v1`. Requests with a body use `Content-Type: application/json`.

## Browse subjects and quizzes

| Request | Response |
| --- | --- |
| `GET /subjects` | `{ subjects: [{ id, title, topicCount }] }` |
| `GET /subjects/:subjectId/topics` | `{ topics: [{ id, subjectId, title, quizCount }] }` |
| `GET /topics/:topicId/quizzes` | `{ quizzes: [quizSummary] }` |
| `GET /quizzes/:quizId` | `{ quiz: quizSummary }` |
| `GET /quizzes` | `{ quizzes: [quizSummary] }` |

A `quizSummary` contains `{ id, title, subject, subjectId, topicId, questionCount }`. Start a room with its `id` to get the timed questions.

## Play and score

Room creation and joining issue a room-scoped guest token. Pass it as `Authorization: Bearer <token>` for subsequent room requests.

| Method and path | JSON body | Response |
| --- | --- | --- |
| `POST /rooms` | `{ quizId, name, mode, profileToken? }` | 201, `{ token, room }`. Mode is `solo` or `multiplayer`. |
| `POST /rooms/:code/join` | `{ name, profileToken? }` | 201, `{ token, room }`. Multiplayer lobby only. |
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
- `result` is null until the game finishes, then contains the caller's `{ score, maxScore, answeredCount }`. A correct answer earns one point. Incorrect and unanswered questions earn zero.
- `review` is null until the game finishes, then contains all questions with `correctOptionId`, `explanation`, and the caller's `selectedOptionId`.

Use quiz catalog → create or join → lobby → start → questions → results. In solo mode, the player is also the host. In multiplayer, share the room code and poll room state about once a second while the lobby or round is visible. Enable **Next** for the host when `roundClosed` is true. Answers close after 30 seconds or when everyone answers. Rooms support up to eight players. Room APIs return errors as `{ message }`, with the HTTP status indicating validation, authorization, or game-state conflicts.

## Leaderboard

Create an optional guest profile with `POST /profiles` and `{ name }`. The 201 response contains `{ profile: { id, name }, token }`. Keep this token private and reuse it as `profileToken` whenever that player creates or joins a room. The room still issues its own token for gameplay. The profile name is public on the leaderboard, and the profile ID lets the frontend identify its own entry. Players can continue to play anonymously by omitting `profileToken`.

Call `GET /leaderboard` for the global top 50, or add any combination of `subjectId`, `topicId`, and `quizId` as query parameters. For example, `GET /leaderboard?subjectId=polity` returns a subject leaderboard. The response is `{ scope, entries: [{ rank, playerId, name, score, quizzesCompleted }] }`.

The board totals each profile's best score per quiz in that scope. Linked players who answered at least one question become eligible when the room finishes. Replays can improve a best score. Players with equal totals share a rank. Existing anonymous games keep their room results.
