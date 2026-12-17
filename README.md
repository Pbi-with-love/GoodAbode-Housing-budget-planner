# GoodAbode

GoodAbode is a student project by **GoodCode (Hephaestus)** at TAMK. We built it around one question a student moving to Tampere might ask. If I can spend €800 a month on housing, which homes can I afford?

A €690 studio with €70 in utilities and €20 for internet costs **€780 a month**. That leaves €20 of the housing budget. The total excludes food, transport, deposits and furniture. The demo homes illustrate the calculation. We do not check vacancies with external housing providers.

[Course VM](http://172.16.7.124:8080/) · [Issues](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues) · [Sprint board](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/boards)

The VM address is on the school network. Off campus, connect to the school VPN. The homepage and health endpoint returned HTTP 200 on 16 December 2026. Access outside the school network remains unverified.

## Try the housing search

1. Browse **All homes** or open **Explore** to see homes on the map.
2. Sign in and open **Account → Budget**. Save a monthly amount.
3. Filter by price or nearby services and compare two or three homes. The maximum cost filter applies only to the search.
4. Save interesting homes to a collection. Where a listing has an owner, open the listing to contact them.

A destination search can show an estimated driving route. Nearby walking estimates and driving times do not include live public transport schedules. Users can also ask the AI assistant about housing, exchange private messages and share experiences in community groups. Landlords manage their listings in Housing. Administrators can manage listings across owners.

### Peer-requested change — budget preview

A tester wanted to know whether it was worth opening Explore after saving a budget. Settings now shows how many published homes fit, using each card’s full monthly total. For example, the test data gives **3 of 6 homes** at €800. A failed request offers a retry instead of showing zero matches. See [BudgetSettings](frontend/src/components/BudgetSettings.tsx), [regression tests](frontend/src/pages/BudgetPage.test.tsx) and [the outstanding exact-match issue](docs/TEST_PLAN.md#10-defect-tracking).

## Run locally with Docker Compose

Install Docker with Compose v2. The stack starts nginx, Express and Redis. **PostgreSQL is external.** Use a development database with the original housing and user tables. The current [migration directory](backend/migrations) starts at 0002, so an empty PostgreSQL database alone is insufficient.

1. Obtain a development copy of the base schema from the team. Check [the schema notes](docs/database/schema.md) and which migrations have already been applied. Apply missing SQL files in numerical order through 0012 using the database administrator’s migration process. Migration 0007 needs pgvector in the `extensions` schema. The server checks connectivity on startup and does not apply migrations.
2. From the repository root, copy the example only if you have no local file.

```sh
cp -n backend/.env.example backend/.env
```

3. Set `DATABASE_URL` in `backend/.env` to the development database connection string reachable from Docker. Set `SOCIAL_SOCKET_ORIGINS` to the browser origin, e.g. `http://localhost:8080`. Keep credentials outside Git. Compose supplies the internal Redis address.
4. Start and check the services from the root.

```sh
docker compose --env-file backend/.env up -d --build
docker compose --env-file backend/.env ps
curl http://localhost:8080/api/health
```

Open [localhost:8080](http://localhost:8080/). Use the same `--env-file` argument for subsequent Compose commands. If Compose reports a missing database URL, check the file path first. After changing environment values, run `up -d` again. Avoid deleting the media volume when stopping the stack.

### Development without Docker

Use Node.js 22, npm, the same database and a reachable Redis service. Set `REDIS_URL` for the host in `backend/.env`. From the root, run these in separate terminals.

```sh
(cd backend && npm ci && npm run dev)
```

```sh
(cd frontend && npm ci && npm run dev)
```

Open the URL Vite prints. It forwards API, socket and media traffic to port 3000. The Compose backend has no published host port, so starting Vite alone alongside Compose will not reach it.

With Express running directly on port 3000, open [Swagger UI](http://localhost:3000/swagger-ui/) or [OpenAPI JSON](http://localhost:3000/api-doc/openapi.json). The supplied nginx configuration does not forward these two paths on port 8080.

### Optional services

Check `GET /api/assistant/status` before testing chat. Configure the backend with `HOSTINGER_API_KEY` and `HOSTINGER_CHAT_MODEL` for chat and `GEMINI_API_KEY` and `GEMINI_EMBED_MODEL` for embeddings. Use `npm run embed:run` from `backend/` to process the search content with the configured provider. This can incur API usage. Local media storage works without AWS. See [AWS setup](docs/aws-setup.md) for S3, SQS and Lambda.

## Tests and design

```sh
(cd backend && npm ci && npm run build && npm test -- --run)
(cd frontend && npm ci && npm run lint && npm run test:run && npm run build)
```

[React](frontend/src) keeps the map, filters and comparison together in one page. [Express](backend/src) lets both parts use TypeScript. PostgreSQL stores relationships between users, listings and messages. Redis supports caching and communication between server instances. Docker Compose keeps the local and VM service layouts consistent.

- [Architecture and decisions](docs/ARCHITECTURE.md)
- [Test plan, extra integration tests and known issues](docs/TEST_PLAN.md)
- [Charter, team responsibilities and sprint records](docs/CHARTER.md)
- [Final reflection](docs/FINAL_REFLECTION.md)

## Team and AI usage

The team members are Anh Tai Mai, Thomas Laranjo, Junqi Wang and Hangzheng Yi. The [GitLab project members](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/project_members) page lists project accounts.

| Period    | Tool or record                                    | How it was used                                                | How to check the work                                         |
| --------- | ------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| September | Codebuff, recorded in commits 777881c and 1d8d895 | Helped implement the first budget form and housing calculation | Early validation tests and the original cost rules in ADR-002 |
| November  | ChatGPT, Claude                                   | Helped with UI changes                                         | The final UI                                                  |

This log covers development assistance. The assistant available to renters is a separate application feature.
