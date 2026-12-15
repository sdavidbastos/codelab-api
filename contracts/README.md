# CodeLab API contract 0.3.0

Local types-only package generated from `src/modules/contracts/openapi.ts`.
`openapi.json` uses OpenAPI 3.1; `index.d.ts` exports `paths`, `operations`, and
`components`. Import types from `@codelab/api-contract`; use same-origin `/api`,
HttpOnly cookies and the current `X-CSRF-Token` on protected writes. Nullable
percentages mean pending/incomplete/no data, not zero. Student feedback contains
only public cases; server authorization remains mandatory. Since 0.2.0 practice
executions require a session, and 429 responses carry `retryAfterSeconds` plus
the `Retry-After` header (attempt/practice quotas and rate limits). Since 0.3.0
evaluation categories include `NOT_DISPATCHED` (registered, never sent to the
executor), and progress indicators count it apart in `notDispatched`.

Run `npm run contracts:generate`, `npm run contracts:check`, then
`npm run contracts:pack` in the API repository. Install the resulting local
`artifacts/codelab-api-contract-0.3.0.tgz` in the client repository when its
integration is authorized. Do not import Prisma/source files across checkouts.
This package is private and is not published to a registry. No runtime client,
credential, execution token, hidden fixture or database model is included.
