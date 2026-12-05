# Proposal: self-paced rooms, open to friends or anyone

**Status:** proposal from the frontend, for backend review. Nothing is built yet.

## What changes

Rooms are no longer played live. A room is a shared challenge: everyone in it plays the same quiz at their own pace, and the room keeps a leaderboard. A room can be invite-only (joined with its code) or open, in which case anyone can find it in the app and join.

| | Today | Proposed |
| --- | --- | --- |
| Modes | `solo` or `multiplayer` | One kind of room. Practising alone is a room you don't share. |
| Who can join | People with the code, while in the lobby | Invite only: anyone with the code. Open: anyone browsing the app. Either way, until the room closes. |
| Pace | Everyone on the same question; host advances | Each player answers and moves on alone |
| Timer | One shared 30 s deadline per round | 30 s per question, per player |
| Answer shown | When everyone answers or time runs out | Straight after this player answers or their time runs out |
| Room ends | When the host finishes the last round | At a closing time picked when the room is created |
| Results | Scoreboard when the game finishes | Live standings for each player as soon as they finish |
| Names | Typed in for every room | One guest profile, reused across rooms |

## Rules

1. **Profile first.** A player picks a name once and gets a guest profile (`POST /profiles`, as now). The app reuses its `profileToken` for every room, so finished quizzes count on the global leaderboard.
2. **Creating.** The creator chooses a quiz, how long the room stays open (1 hour, 24 hours, 3 days or 7 days) and its visibility: `private` (invite only, the default) or `public` (open to everyone).
3. **Changing visibility.** The creator can switch a room between private and public at any time while it is open.
4. **Joining.** Anyone with the code can join a private room. Public rooms are also listed, and anyone can join from the list. Joining is allowed until `closesAt`.
5. **Playing.** Each player starts whenever they like. Each question gets a 30-second deadline from the moment it is shown to that player. The first answer locks. The correct answer and explanation appear straight after answering or timing out, and the player moves on when ready.
6. **Once per room.** A player answers each question once and plays the quiz once per room.
7. **Finishing.** After the last question, the player's score is final. They see the room standings: everyone who has finished, ranked, plus who is still playing or hasn't started.
8. **Closing.** After `closesAt`, nobody can join or start, and the room disappears from the public list. An attempt already in progress may finish (open question 2). Then the standings are final.

## API changes

Everything stays under `/api/v1`. Room requests keep using the room token returned by create or join.

| Method and path | Body or query | Change |
| --- | --- | --- |
| `POST /rooms` | `{ quizId, profileToken, durationHours, visibility }` | `mode` and `name` are removed: the name comes from the profile. `durationHours` is `1`, `24`, `72` or `168`. `visibility` is `private` or `public`. |
| `PATCH /rooms/:code` | `{ visibility }` | **New.** Creator only, while open. |
| `GET /rooms/public` | `?quizId=&subjectId=&limit=` | Open public rooms, most players first: `{ selfPaced: true, rooms: [publicRoom] }`. No token needed. The frontend uses self-paced rooms only when `selfPaced` is true, and uses its local stand-in until then. |
| `POST /rooms/:code/join` | `{ profileToken }` | Allowed any time before `closesAt`, for private and public rooms. Joining a room you are already in returns your existing room token. |
| `POST /rooms/:code/close` | | **New.** Creator only. Closes the room now. |
| `POST /rooms/:code/start` | | Starts **the caller's** attempt. Any player. |
| `POST /rooms/:code/answers` | `{ questionId, optionId }` | Locks the answer and returns `reveal` straight away. |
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
  "reveal": null,                // { correctOptionId, explanation } once answered or timed out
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

Deadlines are per player and can be applied lazily: any request that touches an attempt whose deadline has passed marks that question unanswered (no point) and returns its reveal. A player who closes the tab and comes back with the same room token gets the question they were on.

## Relation to live global invites (#7, #8)

Self-paced rooms replace the live flow, so not everything from #7 and #8 carries over:

- **Kept:** public listing (`GET /rooms/public`, with `closesAt` instead of the fixed one hour), profiles, Postgres storage and joining by link.
- **No longer used by the frontend:** `POST /global/presence`, `GET /rooms/:code/global-players` and `POST /rooms/:code/invites`. Open rooms cover strangers joining, so nobody needs to keep a screen open to wait for invites.
- **Practice opponents:** worth keeping. Riya and Arjun could appear in a new room's standings as already-finished entries with `isDemo: true`, so a first player never finishes alone. The frontend will show a **Practice** label on them.

## What the frontend changes

- **Home:** join with a code, a list of open rooms, and quizzes by subject. One **Play** action per quiz, with no separate solo and host buttons.
- **Quiz page:** replaces "Set up your game". It shows the open rooms for this quiz, then "Start your own room" with how long it stays open and whether anyone can join. There's no mode choice and no name field.
- **Room:** replaces the lobby. It shows the code and invite link, an "Anyone can join" switch for the creator, the closing time, who has joined and who has finished, and **Start quiz**. Nobody waits for anyone.
- **Question and answer:** per-player timer. The answer and explanation show straight after locking in, then Next. No players-answered panel and no polling during play.
- **Results:** your score, live room standings (polled every few seconds on this screen only), your answer review, and a link to the global leaderboard.

## Decisions

These were open questions; the frontend has settled them for the hackathon. Push back on the pull request if any is costly to build.

1. **Player limit:** 50 per room. Joining a full room returns 409 "This room is full."
2. **Closing mid-attempt:** an attempt started before `closesAt` may finish. Its score counts in the final standings.
3. **Ties:** a higher score ranks first. Equal scores are split by faster total answer time (time from each question being shown to its answer, with timeouts counting as 30 s). Add `totalTimeMs` to each `standings.finished` entry. The global leaderboard keeps its shared ranks.
4. **Ending early:** the creator can close the room with `POST /rooms/:code/close`. It sets `closesAt` to now.
5. **Moderation:** no filter for now. Names stay limited to 32 characters, as today.
6. **Existing rooms:** rooms made under the live rules can simply expire. No migration is needed.
