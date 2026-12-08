# Quiz Battle query performance

The web app requests 16 topics or leaderboard entries, eight live rooms, and 12 history entries at a time. Each scrollable list fetches another page near its end. The library sends filter metadata on the first page and only offers chapters within the selected class and subject. Legacy API requests still return their original list shapes.

| Read path | Query behavior |
| --- | --- |
| Library browse and filters | PostgreSQL groups eligible questions by source, subject, topic and chapter before joining display labels. The API shares these counts across browse scopes, and slices a stable, cached topic ordering for each page. |
| Library search | Book, course, chapter and subject names come from cached catalog labels. Searches with remaining free-text terms still inspect eligible question prompts to preserve substring matching. Identical term sets reuse cached counts. |
| Quiz picker, subjects, daily practice, and quiz details | Reuse the published catalog snapshot. Quiz lists already support pagination. Subject lists and daily practice are small, and the API caches class membership and practice capacities. |
| Warm-up and practice | Warm-up cards fetch one question at a time from a shared round-robin deck. The API rechecks the current question before displaying or grading it. Curated quiz creation avoids a second full count for fixed-size requests. |
| Room browsing | Query the active candidates and page their counts first. Fetch quiz snapshots and compute top scores only for rooms in the returned page. Existing visibility, eligibility and ordering rules apply. |
| Room playback and invitations | The room read joins settings by primary key. Polling skips hidden browser tabs. Home skips rooms and rankings entirely when its layout hides those panels. Room and presence queries remain bounded by room capacity and invitation limits. |
| Leaderboard | Rank before paginating to preserve ties. Reuse popular pages briefly across visitors. Historical scores still use indexed quiz bests, and dated scores use the finished-attempt index. |
| History and progress | History fetches one page with a stable order and batches room standings for that page. Progress computes its two date windows from indexed profile membership and attempt lookups. It needs the full bounded window for accurate percentages. |
| Account and subscription | Profile and session token lookups use unique indexes. Subscription and quiz-grade updates retain their existing transaction boundaries. |
| Admin coverage | This explicit audit view reads the whole bank to calculate coverage. It is isolated from the player routes and rate-limited. |

PostgreSQL can answer eligible-bank metadata reads from the partial catalog index. The eligibility check itself is unchanged, including duplicate choices and rejected imported figure prompts. Room indexes cover host lookup, expiry and room invitations. SQLite retains its original option-validation expression and shares the portable indexes.
