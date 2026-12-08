# Quiz API

Quiz Battle base URL is `https://quizbattel.com/api/v1`. For local development, use `http://127.0.0.1:3000/api/v1`. Requests with a body use `Content-Type: application/json`.

## Browse subjects and quizzes

| Request | Response |
| --- | --- |
| `GET /subjects` | `{ subjects: [{ id, title, topicCount }] }` |
| `GET /subjects/:subjectId/topics` | `{ topics: [{ id, subjectId, title, quizCount }] }` |
| `GET /topics/:topicId/quizzes` | `{ quizzes: [quizSummary] }` |
| `GET /quizzes/:quizId` | `{ quiz: quizSummary }` |
| `GET /quizzes` | `{ quizzes: [quizSummary] }` |

`GET /practice/capacity?quizId=indian-polity` returns the number of eligible questions in the subject practice pool. School maths uses the selected class. Omit the quiz ID for mixed General Studies. A fixed practice count can be any integer from 1 through the smaller of the available count and 120. Zero requests a random length.

A `quizSummary` contains `{ id, title, subject, subjectId, topicId, questionCount }`. Start a room with its `id` to get the timed questions.

Both quiz lists accept `limit` (1–50) and `offset` (starting at 0). With either argument present, the response includes `total`, the count before pagination. For example, `GET /quizzes?subjectId=polity&limit=6&offset=0` gives the first six polity quizzes. The global quiz list also accepts `subjectId`, `topicId`, `classLevel` (6–12), and `search`, which matches quiz titles case-insensitively. Class filtering includes playable sets with questions tagged for that class.

For new self-paced rooms, each player starts and advances independently. See the [self-paced API](self-paced-rooms.md) for creation, invitations, attempts, and standings.

## Library search and curated quizzes

`GET /library` accepts `subjectId`, `classLevel` (6–12), `topicId`, `sourceId`, `chapterId`, `search`, `limit`, and `offset`. Search can recognize class, subject, book, topic and named or numbered chapters. Published quiz results appear in `quizzes` and `total`. The first page also carries `facets`, `applied` filters, `available` and `topics`. Each topic includes its eligible question count for the active filters. With `view=topics&limit=16&offset=0`, the API skips published quiz lookup and returns up to 16 topic rows, a `topicTotal` and the next offset in `next`. A null `next` marks the end. Only the first page includes the eligible question total and Class, Subject and Chapter options. Chapter choices are scoped to the selected class and subject. Requests without a topic limit keep the legacy response shape.

`POST /library/curated` takes `{ scope, profileToken, mode, visibility, questionCount }`. The scope uses the same filters and search as the library. A count of 0 picks between 3 and 20 questions, capped by the pool size. An explicit count may be up to 120 if the pool has enough questions. The response is a self-paced room with a snapshot of the selected questions. Solo play starts immediately. Multiplayer returns the invite details before the host starts.

## Daily practice and coverage

`GET /daily-practice` returns `{ quiz, refreshAt }`. It selects a playable quiz from the database catalog by the India calendar day. `refreshAt` is the next midnight in India, expressed as milliseconds since the Unix epoch.

The public, read-only web dashboard at `/admin` uses `GET /admin/coverage`. The response includes subject, topic, and chapter labels, question counts grouped by those dimensions and class, quiz summaries, and the question counts for each quiz’s groups. The dashboard includes registered chapters with zero questions. Questions without source chapter metadata appear as unassigned. Ready counts require approval, eligible options, and permitted reuse. Draft counts include only questions awaiting review.

## Quick warm-up

`GET /warmup` returns `{ question }` with an approved question’s `id`, `context`, `prompt`, `options`, `subjectId`, and `topicId`. The `subject` field contains the subject’s display name. Pass the current `id` as `after` for the next question. The sequence starts over after the last approved question. An empty bank returns `{ question: null }`.

`POST /warmup/answer` accepts `{ questionId, optionId }` and returns `{ correct: false }` or `{ correct: true, explanation }`. Warm-up answers are separate from scored quiz attempts.

## Simulated challenges

Start a private practice challenge with `POST /practice` and `{ profileToken, questionCount: 10, practiceOpponents: true, practiceOpponentId }`. The opponent ID can be `demo-riya`, `demo-kabir`, `demo-meera`, `demo-arjun`, `demo-diya`, or `demo-aman`. The opponent progresses during the attempt and is marked as simulated on the roster and standings. Omitting the opponent ID keeps the default practice format.

## Shared-round play and scoring

Room creation and joining issue a room-scoped guest token. Pass it as `Authorization: Bearer <token>` for subsequent room requests.

| Method and path | JSON body | Response |
| --- | --- | --- |
| `POST /rooms` | `{ quizId, name, mode, profileToken?, visibility?, demoPlayers? }` | 201, `{ token, room }`. Mode is `solo` or `multiplayer`. |
| `POST /rooms/:code/join` | `{ name, profileToken? }` | 201, `{ token, room }`. Open multiplayer lobby or active game. |
| `GET /rooms/:code` | | Room state for the authenticated player |
| `POST /rooms/:code/start` | | Room state. Host only. The host can start immediately. |
| `POST /rooms/:code/answers` | `{ questionId, optionId }` | Room state. First choice locks. Retrying the same choice for the current round returns its state. |
| `POST /rooms/:code/advance` | `{ questionId }` | Room state. Host only, once everyone answers or time runs out. |

Room state fields:

- `code`, `mode`, `status` (`lobby`, `active`, or `finished`), `quiz` (catalog entry).
- `you: { id, isHost, selectedOptionId }` and `players: [{ id, name, score, hasAnswered, isDemo }]`. Players are ordered by score. Each correct answer earns one point.
- `serverTime` and `deadlineAt` are Unix milliseconds. The deadline is null outside an active round. Use their difference to initialize the local countdown.
- `question` is null outside an active round. Otherwise it contains `{ id, number, prompt, options: [{ id, text }] }`. Question numbers start at 1.
- `roundClosed` is true when the active round ends. `reveal` is null during an open round, then contains `{ correctOptionId, explanation }` until the host advances.
- `result` is null until the game finishes, then contains the caller's `{ score, maxScore, answeredCount }`. A correct answer earns one point. Incorrect and unanswered questions earn zero.
- `review` is null until the game finishes, then contains all questions with `correctOptionId`, `explanation`, and the caller's `selectedOptionId`.

Use quiz catalog → create or join → lobby → start → questions → results. In solo mode, the player is also the host. In multiplayer, share the room code and poll room state about once a second while the lobby or round is visible. Enable **Next** for the host when `roundClosed` is true. Answers close after 30 seconds or when everyone answers. Rooms support up to eight human players. Room APIs return errors as `{ message }`, with the HTTP status indicating validation, authorization, or game-state conflicts.

## Global players and friend links

A multiplayer host can share the frontend link `/#/room/<code>` and send individual invitations in the lobby or during play. Choose `visibility: "public"` at creation to also list the room for one hour. The default is private. Solo rooms are private. Joining during play starts the guest on the current question with its existing deadline. A revealed question stays closed for everyone. Missed rounds earn zero.

| Request | Behavior |
| --- | --- |
| `GET /rooms/public` | Returns `{rooms}` with code, quiz summary, creatorName, status and human playerCount. Full and finished rooms drop out. |
| `POST /global/presence` | With a **profile** bearer token and `{"available":true}`, opt in to the directory for 60 seconds and fetch `{invites}` with the same room summaries. Refresh while the inbox is open. Send false to leave. |
| `GET /rooms/:code/global-players` | With the host's **room** bearer token, lists available players as `{players:[{id,name,invited}]}`. |
| `POST /rooms/:code/invites` | With the host's room token and `{profileId}`, sends an in-app invitation valid for one hour. Repeated sends refresh the same invitation. |
| `POST /rooms/:code/join` | Accept a global invitation, public listing or friend link with the regular join call. A seat is taken only on joining. |

New multiplayer rooms include two automated practice opponents, Riya and Arjun, by default. Set `demoPlayers: false` to play with people only. Render a **Demo** label wherever a player has `isDemo: true`. Demos answer and score in the room, take no human seats and never appear on the global leaderboard. A round can close as soon as all humans have answered.

## Leaderboard

Create an optional guest profile with `POST /profiles` and `{ name }`. The 201 response contains `{ profile: { id, name }, token }`. Keep this token private and reuse it as `profileToken` whenever that player creates or joins a room. The room still issues its own token for gameplay. The profile name is public on the leaderboard, and the profile ID lets the frontend identify its own entry. Players can continue to play anonymously by omitting `profileToken`.

To change a display name, send `PATCH /profiles/me` with `{ name }` and the profile bearer token. The response contains `{ profile: { id, name } }`. Room rosters and leaderboard entries use the updated name.

Call `GET /leaderboard` for the global top 50, or add any combination of `subjectId`, `topicId`, and `quizId` as query parameters. For example, `GET /leaderboard?subjectId=polity` returns a subject leaderboard. The response is `{ scope, entries: [{ rank, playerId, name, score, quizzesCompleted }] }`. Add `limit` (1–50) and `offset` to page beyond the initial batch. Paged responses include `next`, and ties retain their overall rank across pages.

Use `period=weekly` for the last 7 days or `period=monthly` for the last 30 days. Each player’s best completed self-paced attempt per quiz counts in that period. Dated rankings use recorded attempts.

The board totals each profile's best score per quiz in that scope. Linked players who answered at least one question become eligible when the room finishes. Replays can improve a best score. Players with equal totals share a rank. Existing anonymous games keep their room results.


## Player progress

`GET /profiles/progress` uses the profile bearer token. It returns the last 14 India calendar days of completed quizzes and accuracy, compares them with the prior 14 days, and groups question outcomes by subject. Accuracy uses all questions in each completed attempt, including unanswered ones. The API returns `null` for accuracy changes when either period has no questions.

Each `GET /profiles/history` entry includes accuracy, answered count and room placement when at least two players have finished. Placement follows the room standings and can change as other players finish.
