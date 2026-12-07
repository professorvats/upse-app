# Quiz Battle

A quiz app for UPSC preparation with solo practice and multiplayer rooms.

- `frontend/` is the client workspace. Use the `codex/frontend` branch for frontend work and open pull requests into `main`.
- `backend/` is the API workspace. See the [frontend API contract](docs/quiz-api.md) for the integration flow.

To contribute directly, accept the GitHub collaborator invite, then run:

```sh
git clone --branch codex/frontend https://github.com/professorvats/upse-app.git
cd upse-app
```

Keep frontend changes in `frontend/`, push them to `codex/frontend`, and open a pull request to `main`. The [frontend README](frontend/README.md) covers API setup.

For local development with Node.js 24 or later, run `npm --prefix backend ci` and `npm --prefix backend start` in one terminal. In another, run `npm --prefix frontend ci` and `npm --prefix frontend run dev`, then open `http://localhost:5173`. Vite proxies `/api/v1` to the local API on port 3000.

See the [Docker deployment guide](docs/deployment.md) for production setup, the [content pipeline](docs/content-pipeline.md) for publishing reviewed questions, and the [imported question pools](docs/content-imports.md) for the UPSC/KSG/NCERT material in the bank.

For the Telegram-hosted Mini App and bot launcher, follow the [Telegram Serverless deployment guide](docs/telegram-serverless.md).
