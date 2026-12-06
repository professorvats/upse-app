# Self-paced quiz rooms

The hosted frontend uses these endpoints for new rooms. Existing clients can finish rooms created under the shared-round rules.

## What changes

Rooms are no longer played live. A room is a shared challenge: everyone in it plays the same quiz at their own pace, and the room keeps a leaderboard. A room can be invite-only (joined with its code) or open, in which case anyone can find it in the app and join.

| | Today | Proposed |
| --- | --- | --- |
| Modes | `solo` or `multiplayer` | One kind of room. Practising alone is a room you don't share. |
| Who can join | People with the code, while in the lobby | Invite only: anyone with the code. Open: anyone browsing the app. Either way, until the room closes. |
| Pace | Everyone on the same question; host advances | Each player answers and moves on alone |
| Timer | One shared 30 s deadline per round | 30 s per question, per player |
| Answer shown | When everyone answers or time runs out | At the end of the player’s attempt |
| Room ends | When the host finishes the last round | At a closing time picked when the room is created |
| Results | Scoreboard when the game finishes | Live standings for each player as soon as they finish |
| Names | Typed in for every room | One guest profile, reused across rooms |

## Rules

1. **Profile first.** A player picks a name once and gets a guest profile (`POST /profiles`, as now). The app reuses its `profileToken` for every room, so finished quizzes count on the global leaderboard.
2. **Creating.** A new room can accept guests before the creator selects a quiz. The app closes new rooms after 24 hours. The creator chooses invite-only (`private`) or open to everyone (`public`).
3. **Changing visibility.** The creator can switch a room between private and public at any time while it is open.
4. **Joining.** Anyone with the code can join a private room. Public rooms are also listed, and anyone can join from the list. Joining is allowed until `closesAt`.
5. **Playing.** Each player starts whenever they like. Each question gets a 30-second deadline from the moment it is shown to that player. The first answer locks. The app advances immediately. Players review correct answers and explanations after finishing.
6. **Once per room.** A player answers each question once and plays the quiz once per room.
7. **Finishing.** After the last question, the player's score is final. They see the room standings: everyone who has finished, ranked, plus who is still playing or hasn't started.
8. **Closing.** After `closesAt`, nobody can join or start, and the room disappears from the public list. An attempt already in progress may finish (open question 2). Then the standings are final.

## API changes

Everything stays under `/api/v1`. Room requests keep using the room token returned by create or join.

| Method and path | Body or query | Change |
| --- | --- | --- |
| `POST /rooms` | `{ quizId?, profileToken, durationHours, visibility }` | The name comes from the profile. The app sends `24`. Legacy requests for a longer duration are capped at 24 hours. `visibility` is `private` or `public`. |
| `PATCH /rooms/:code` | `{ visibility, quizId?, durationHours?, demoPlayers? }` | Creator only, while open. Set `quizId` to an empty string to clear the selection. Changing the quiz requires that nobody has started. A duration update is capped at 24 hours from creation. |
| `GET /rooms/public` | `?quizId=&subjectId=&limit=` | Use `pace=self` for a self-paced listing, most players first: `{ selfPaced: true, rooms: [publicRoom] }`. Fully completed rooms are omitted. An optional profile bearer token also hides rooms that player has finished. |
| `POST /rooms/:code/join` | `{ profileToken }` | Allowed any time before `closesAt`, for private and public rooms. Joining a room you are already in returns your existing room token. |
| `POST /rooms/:code/close` | | **New.** Creator only. Closes the room now. |
| `POST /rooms/:code/start` | | Starts **the caller's** attempt once the host has selected a quiz. Any player. |
| `POST /rooms/:code/answers` | `{ questionId, optionId, autoAdvance? }` | Locks the answer. Pass `autoAdvance: true` to receive the next question or final results in the same response. |
| `GET /profiles/rooms` | Profile bearer token, optional `subjectId` | Active rooms created by the caller, including invite-only rooms. |
| `GET /leaderboard` | Optional `includeDemo=true` | Includes labeled demo scores in the selected quiz, topic, subject or global ranking. |
| `GET /profiles/history` | Profile bearer token | Returns the profile’s last 100 completed attempts, newest first, with room code, quiz, score and completion time. |
| `POST /rooms/:code/advance` | `{ questionId }` | Moves **the caller** on, once they have answered or their deadline has passed. After the last question it finishes their attempt. |
| `GET /rooms/:code` | | Room plus the caller's progress (below). |

`publicRoom`:

```jsonc
{
  "code": "K7QM4P",
  "quiz": { "id": "indian-polity", "title": "Indian Constitution Basics", "subject": "Polity", "questionCount": 4 },
  "creatorName": "Ananya",
  "playerCount": 6,
  "finishedCount": 4,
  "topScore": 4,
  "closesAt": 1796541600000
}
```

### Room state

```jsonc
{
  "code": "K7QM4P",
  "quiz": { … },
  "visibility": "public",        // "private" | "public"
  "status": "open",              // "open" | "closed"
  "closesAt": 1796541600000,
  "serverTime": 1796455200000,
  "creatorName": "Ananya",
  "you": {
    "id": "…",
    "isCreator": true,
    "attempt": "playing",        // "notStarted" | "playing" | "finished"
    "selectedOptionId": null
  },
  "players": [                   // everyone who joined: no scores until the caller finishes
    { "id": "…", "name": "Meera", "isCreator": false, "attempt": "finished" }
  ],
  "question": { "id": "…", "number": 2, "prompt": "…", "options": [ … ] },  // null unless playing
  "deadlineAt": 1796455230000,   // the caller's deadline, null unless playing
  "reveal": null,
  "canAdvance": false,           // true after locking an answer or reaching the deadline
  "result": null,                // { score, maxScore, answeredCount } once finished
  "review": null,                // as today, once finished
  "standings": null              // once the caller has finished
}
```

`standings`:

```jsonc
{
  "finished": [
    { "rank": 1, "playerId": "…", "name": "Meera", "score": 4, "finishedAt": 1796455300000 },
    { "rank": 2, "playerId": "…", "name": "Ananya", "score": 3, "finishedAt": 1796455260000 }
  ],
  "playing": [ { "playerId": "…", "name": "Rohan", "questionNumber": 2 } ],
  "notStarted": [ { "playerId": "…", "name": "Kabir" } ]
}
```

Each `finished` entry also carries `totalTimeMs`. Equal scores are ranked by it, fastest first (see Decisions). `players` also fixes a gap in today's API: other players' host or creator status wasn't exposed.

### Timer expiry and resuming

Deadlines are per player and can be applied lazily: any request that touches an attempt whose deadline has passed allows the client to advance without earning a point. A player who closes the tab and comes back with the same room token gets the question they were on.

## Relation to live global invites (#7, #8)

Self-paced rooms replace the live flow, so not everything from #7 and #8 carries over:

- **Kept:** public listing (`GET /rooms/public`, with `closesAt` instead of the fixed one hour), profiles, Postgres storage and joining by link.
- **Direct invitations:** `POST /global/presence`, `GET /rooms/:code/global-players` and `POST /rooms/:code/invites`. Players can also browse open rooms or share a friend link.
- **Practice opponents:** With `demoPlayers: true`, Riya and Arjun appear in the room’s standings as already-finished entries with `isDemo: true`, so a first player never finishes alone. The frontend shows a **Practice** label on them.

## What the frontend changes

- **Home:** join with a code, a list of open rooms, and quizzes by subject. The open-rooms card has **Create room** and **Solo quiz** actions. Completed attempts are available under **Results**. Profiles receive invitations automatically while the app is open.
- **Quiz page:** replaces "Set up your game". It shows the open rooms for this quiz, then "Start your own room" with how long it stays open and whether anyone can join. There's no mode choice and no name field.
- **Room:** replaces the lobby. It shows the code and invite link, an "Anyone can join" switch for the creator, the closing time, who has joined and who has finished, and **Start quiz**. Nobody waits for anyone.
- **Question and answer:** per-player timer. The first tap locks the answer and loads the next question. Correct answers and explanations appear in the final review.
- **Results:** your score, live room standings (polled every few seconds on this screen only), your answer review, and a link to the global leaderboard.

## Decisions

These were open questions; the frontend has settled them for the hackathon. Push back on the pull request if any is costly to build.

1. **Player limit:** 50 per room. Joining a full room returns 409 "This room is full."
2. **Closing mid-attempt:** an attempt started before `closesAt` may finish. Its score counts in the final standings.
3. **Ties:** a higher score ranks first. Equal scores are split by faster total answer time (time from each question being shown to its answer, with timeouts counting as 30 s). Add `totalTimeMs` to each `standings.finished` entry. The global leaderboard keeps its shared ranks.
4. **Ending early:** the creator can close the room with `POST /rooms/:code/close`. It sets `closesAt` to now.
5. **Moderation:** no filter for now. Names stay limited to 32 characters, as today.
6. **Existing rooms:** rooms made under the live rules can simply expire. No migration is needed.
