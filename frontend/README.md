# Frontend

Build the client in this directory on `codex/frontend`. The [quiz API contract](../docs/quiz-api.md) describes the screens and requests needed for solo practice and multiplayer.

## Live development API

Use `https://elected-angels-inc-accomplish.trycloudflare.com/api/v1` as your API base URL. Check availability at [health](https://elected-angels-inc-accomplish.trycloudflare.com/health).

The temporary HTTPS preview runs from the maintainer's Mac. The URL works while the Mac and tunnel are online. Browser requests are allowed from localhost and 127.0.0.1 on ports 3000, 5173, and 8081.

Send `{}` with `Content-Type: application/json` for `POST /rooms/:code/start` through the preview. Use the room token in the `Authorization` header as described in the [API contract](../docs/quiz-api.md).

To run the backend yourself, use Node.js 24 or later and run `cd backend && npm ci && npm start` from this checkout. Set the client to `http://127.0.0.1:3000/api/v1` for that setup.
