# UPSC Prep

A quiz app for UPSC preparation with solo practice and multiplayer rooms.

- `frontend/` is the client workspace. Use the `codex/frontend` branch for frontend work and open pull requests into `main`.
- `backend/` is the API workspace. See the [frontend API contract](docs/quiz-api.md) for the integration flow.

To contribute directly, accept the GitHub collaborator invite, then run:

```sh
git clone --branch codex/frontend https://github.com/professorvats/upse-app.git
cd upse-app
```

Keep frontend changes in `frontend/`, push them to `codex/frontend`, and open a pull request to `main`. To run the backend before its pull request lands, check it out alongside the frontend:

```sh
git fetch origin
git worktree add --detach ../upse-backend origin/codex/backend
cd ../upse-backend/backend
npm ci
npm start
```

The local API is at `http://127.0.0.1:3000`. Start the frontend in a separate terminal.
