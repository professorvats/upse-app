# Deploy Quiz Battle on Telegram Serverless

Telegram hosts the Mini App, the bot’s private-chat `/start` handler, the `quiz` endpoint and the SQLite database. The endpoint takes the caller’s identity from Telegram’s verified launch data. Quiz Battle profiles, room membership, answers, scores and invitations are specific to this bot. Opening the Mini App signs the player in using their verified Telegram identity. The first launch uses their Telegram first name on the leaderboard. Players can edit that name and use the same account on another device. Tap **Start quiz** for ten General Studies questions, then **View leaderboard** on the results screen.

## Build and publish

1. In BotFather, select the Quiz Battle bot, enable Serverless and obtain the access token under **Serverless → CLI Access**. From `frontend/`, run `npm ci` and `npx tgcloud login`. Enter the token at the CLI prompt. For CI, store it as the secret `TGCLOUD_TOKEN`.
2. Set `VITE_TELEGRAM_BOT_USERNAME` to the bot’s username without the @ in `frontend/.env.telegram.local` to enable shareable Telegram room links. Players can also join by room code.
3. From `frontend/` on Node.js 24+, run `npm run test:telegram`, `npm run build:telegram`, then `npx tgcloud status`. The build copies the repository’s curated quiz and practice modules into the server-only library. Publish future content updates by rebuilding and pushing. Content published separately to the web database needs an explicit content release to reach Telegram.
4. For an existing bot, run `npx tgcloud fetch` and review `npx tgcloud diff` before pushing. Run `npm run deploy:telegram`, then `npx tgcloud migrate`. Review and apply the migration for `quiz_profiles` and `quiz_rooms`. Room snapshots include the questions and answer keys for the lifetime of the room. The endpoint returns the current question during play and the answer review after completion.
5. Set the bot’s **Main Mini App** URL in BotFather to the HTTPS address printed by the CLI. Send `/start` and tap **Play Quiz Battle**. Create a room, join from a second Telegram account, and finish the same quiz with both accounts. Check standings, reopen the app and check quiz history.

The web and mobile clients continue to use the Fastify API. The Telegram build supports free play with its own rooms and rankings. Configure each test bot with its own CLI credentials and username.

[Telegram Serverless documentation](https://core.telegram.org/bots/serverless/) · [Main Mini App launch links](https://core.telegram.org/bots/webapps#launching-the-main-mini-app)
