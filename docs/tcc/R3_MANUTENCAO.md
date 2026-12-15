# R3 — manutenção

Entrega de 15 de dezembro de 2026, terceiro e último ajuste da revisão
arquitetural de B01–B14. Não muda rotas, contrato (continua 0.3.0), schema ou
migrações. Deixa o código mais fácil de manter antes da B15.

## Código morto removido

`compareTextOutput` e `normalizeTextOutput` reproduziam em TypeScript a regra
`judge0_text_rstrip_v1`, mas só os testes as chamavam: quem compara a saída é o
Judge0 (`expected_output` contra `IsolateJob#strip`). A regex de sufixo
(`/[...]+$/u`) tinha custo quadrático em saídas com muitos espaços internos. O
arquivo virou `comparison-policy.ts`, só com o identificador e a descrição que
a projeção pública mostra. Os 23 testes da função saíram; o teste da projeção
discente ficou em `test/student-projection.spec.ts`.

## Máquina de estados de `CaseResult`

Antes, as transições estavam espalhadas: listas de estados em quatro arquivos
(`attempt-execution-policy`, `attempt-quota`, `attempt-consolidation`, o store)
e cada `updateMany` com o seu `WHERE` à mão. A fonte real era o trigger
`b11_case_identity` no PostgreSQL.

`src/modules/attempts/case-state.ts` concentra tudo:

- `CASE_TRANSITIONS`: as transições permitidas, uma por estado do enum.
- Grupos nomeados: `TERMINAL_CASE_STATES` (calculado da tabela),
  `POLLABLE_CASE_STATES` (com token, aguardando veredito),
  `IN_FLIGHT_CASE_STATES` (rodada em andamento para cota e resumos) e
  `FAILED_CASE_STATES` (falhas operacionais).
- `CASE_MOVES`: as oito escritas que a API faz (despacho, confirmações, incerteza,
  expiração, início, conclusão e erro), cada uma com origem e destino. Store e
  consultas usam `movableFrom(move)` como guarda do UPDATE.

`test/case-state.spec.ts` lê as migrações (sem banco) e falha se a tabela
divergir do trigger vigente, se os estados terminais ou "com token" divergirem
do trigger e da restrição `CHECK`, se alguma escrita pedir uma transição que o
banco recusa, ou se um estado ficar fora do enum. Mudar o ciclo de vida exige
migração e atualização da tabela juntas.

Ao comparar, confirmei que a rejeição tardia (`DISPATCH_UNCERTAIN → REJECTED`)
é aceita: a migração da B12 ampliou o trigger da B11.

## ESLint e Prettier

- **Prettier** com a configuração do web (`singleQuote`, `trailingComma: all`,
  `printWidth: 100`). Fora: gerados (`src/generated`, `contracts/`, `dist/`),
  documentação, compose, CI e skills. Todo o código foi reformatado de uma vez
  (cerca de 110 arquivos, sem mudança de comportamento). Algumas cadeias de
  chamadas só estabilizam numa segunda passada, por isso `./scripts/api format`
  roda duas.
- **ESLint** com `recommendedTypeChecked` do typescript-eslint, só regras de
  correção. Nos testes ficam desligadas as regras `no-unsafe-*` (corpos do
  Supertest são `any`) e `require-await` (mocks); nos DTOs, `no-control-regex`
  (eles rejeitam caracteres de controle de propósito). Parâmetros com `_` são
  intencionais. Arquivos de ferramenta fora do `tsconfig` têm só regras de
  sintaxe.
- Ajustes que o lint apontou: `environment.ts` converte valores com uma função
  explícita (um objeto nunca vira `'[object Object]'`; `null` continua sendo
  ausência), `assertBatch` não alarga o array para `any`, o CLI declara o tipo do
  DTO validado e um helper de teste converte `URLSearchParams` explicitamente.
  Os avisos de quebra de linha antes de `(` em `it.each` sumiram com o Prettier.
- `./scripts/api test` passa a rodar lint e checagem de formato antes dos testes;
  a CI os roda por `npm run check`. Novas dependências de desenvolvimento,
  versões fixas: `eslint` 10.17.0, `@eslint/js` 10.0.1, `typescript-eslint`
  8.76.0 e `prettier` 3.10.3.

## Status num lugar só

O estado do backend aparecia no README, na arquitetura, no plano e nos dois
`AGENTS.md`, e já tinha divergido: README e arquitetura ainda diziam "próxima:
R2". Agora:

- `docs/tcc/BACKEND_NESTJS_TAREFAS.md` é o único registro (checklist e
  "Próxima tarefa").
- README e arquitetura apontam para ele.
- O `AGENTS.md` da API ficou só com regras duráveis por módulo, sem status,
  contagens ou commits.
- O `AGENTS.md` da raiz do workspace (fora de Git) ficou com as decisões do
  usuário em vigor e ponteiros.

Os detalhes de cada fatia continuam nos documentos `docs/tcc/<ID>_*.md` e o
histórico no Git.

## Verificação

| Verificação | Resultado |
| --- | --- |
| `./scripts/api test` (typecheck, build, ESLint, Prettier, Jest sem rede) | **579/579**, 26 suítes; lint e formato limpos |
| `./scripts/api test-db` (PostgreSQL tmpfs) | **236/236**, 13 suítes |
| `./scripts/api test-load` (40 alunos) | aprovado; despacho p95 0,89 s, sem 5xx |
| `./scripts/test-backend-real` (Judge0 real) | 41/41 operações, 137 requisições, 9 execuções reais |
| `contracts:check` / `contracts:verify` | 0.3.0 aprovado / consumidor isolado aprovado |

Os rápidos caíram de 596 para 579: saíram os 23 casos da comparação removida e
entraram 6 da máquina de estados. Evidências em [R3.json](evidencias/R3.json).

## Limitações

- O ESLint não verifica `scripts/*.mjs` com tipos (estão fora do `tsconfig`).
- A reformatação está num commit próprio (`745dc7f`, `style: format the API with
  Prettier`), listado em `.git-blame-ignore-revs`. Para o `git blame` pulá-lo:
  `git config blame.ignoreRevsFile .git-blame-ignore-revs`.
- Os estados da prática E01 (`CodeExecution`) têm ciclo próprio e não entraram
  nesta centralização.
