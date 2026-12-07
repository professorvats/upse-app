# Deploy Quiz Battle

The root Compose stack builds the React client and the Fastify API from the same checkout. Nginx serves the client, caches fingerprinted assets, and proxies `/api/v1` to the private API container. PostgreSQL holds the question bank, guest profiles, room snapshots, and leaderboards.

## Run the containers

Set `DATABASE_URL` in the environment or in a private Compose env file. Use a PostgreSQL database reachable from the containers. The API runs additive schema setup and inserts the starter quiz bank during startup. Use a separate database or schema for testing. Set `QUIZBATTEL_REVISION` to a unique release tag so the previous container images remain available for rollback.

For a loopback-only deployment, run:

```sh
docker compose -f compose.yaml -f compose.local.yaml up -d --build --wait
curl -fsS http://127.0.0.1:8080/readyz
```

On the Hostinger VPS, set `QUIZBATTEL_DOMAIN=quizbattel.com` and use the Dokploy override. It attaches only Nginx to `dokploy-network` and registers the apex and `www` with Traefik. Nginx reaches the API as `quizbattel-backend:3080` on the private Compose network. Production uses the Quiz Battle PostgreSQL database on the Hostinger server. Reuse the running release’s private Compose environment when deploying a new image so the database connection stays on that server. The Dokploy override mounts the server certificate authority from `/opt/quizbattel/database/postgres-ca.pem` for certificate verification. Guest browser tokens are scoped to the hostname where they were issued.

```sh
docker compose -f compose.yaml -f compose.dokploy.yaml config --quiet
docker compose -f compose.yaml -f compose.dokploy.yaml up -d --build --wait
curl -fsS https://quizbattel.com/readyz
curl -fsS https://quizbattel.com/api/v1/subjects
```

`/healthz` checks Nginx. `/readyz` checks the API and its database connection. Verify both hostnames, a deep link, the catalog, and a full quiz before finishing a rollout. To revert application code, use the previous release's Compose files and image tag. App rollback leaves the database intact. Take a database backup before releases with schema changes and verify the restore procedure separately.

## Question bank

Use PostgreSQL as the source of truth for each question, answer key, approval status, and citation. Most gameplay needs exact filters over the syllabus, question IDs, and published quizzes. The existing room snapshot keeps questions and scoring stable after a room starts. RAG can be added to a separate study assistant for conversational searches over source material, or to the authoring pipeline to surface sources for editors. Keep that work outside the delivery and grading path.

Use the paged [`/quizzes` API](quiz-api.md) for library and picker requests. In a local PostgreSQL 16 benchmark with 100,000 synthetic questions, a six-quiz response used 925 bytes before compression, compared with about 1.19 MB for the compatibility endpoint that returns the entire catalog. The warm catalog query fell from 233 ms to 78 ms across seven runs. These figures describe the local benchmark workload.
