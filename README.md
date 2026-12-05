# UPSC Prep

A quiz app for UPSC preparation with solo practice and multiplayer rooms.

- `frontend/` is the client workspace. Use the `codex/frontend` branch for frontend work and open pull requests into `main`.
- `backend/` is the API workspace. See the [frontend API contract](docs/quiz-api.md) for the integration flow.

To contribute directly, accept the GitHub collaborator invite, then run:

```sh
git clone --branch codex/frontend https://github.com/professorvats/upse-app.git
cd upse-app
```

Keep frontend changes in `frontend/`, push them to `codex/frontend`, and open a pull request to `main`. The [frontend README](frontend/README.md) covers API setup.

Use `https://upsc-prep.2.24.61.239.nip.io/api/v1` for the hosted API. For local development with Node.js 24 or later, run `cd backend && npm ci && npm start`. The local API listens at `http://127.0.0.1:3000`. See the [backend guide](backend/README.md#neon-and-local-verification) for the Neon setup and build commands.
