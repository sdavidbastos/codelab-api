# B14 — contrato público e integração de backend

Entrega de 15 de dezembro de 2026. Formaliza o contrato HTTP consumível pelo
React e valida o fluxo completo da API por HTTP, com contas sintéticas, banco
descartável e o Judge0 **real**. As telas React de envio/avaliação e a validação
de experiência T21 continuam em etapas próprias.

## Contrato publicado

- `src/modules/contracts/openapi.ts` descreve as 41 operações em OpenAPI 3.1,
  escrito à mão e independente de Prisma/modelos internos. `GET /api/openapi.json`
  o serve sem sessão e com `no-store`.
- Schemas de resposta estritos (`additionalProperties: false`), nulos explícitos
  (percentual pendente/incompleto é `null`, nunca 0) e segurança declarada por
  operação: cookie de sessão e, nas escritas protegidas, também `X-CSRF-Token`.
- `npm run contracts:generate` gera `contracts/openapi.json` e
  `contracts/index.d.ts` (openapi-typescript). `contracts:check` falha se os
  artefatos divergirem da fonte; `contracts:verify` empacota `contracts/` e
  compila um consumidor isolado; `contracts:pack` gera o `.tgz` local em
  `artifacts/` (ignorado pelo Git). O pacote `@codelab/api-contract` 0.1.0 é
  privado e só de tipos: sem cliente, credenciais, tokens ou modelos.

## Garantias verificadas por teste rápido

- Inventário: toda rota real dos controllers aparece no documento exatamente uma
  vez, sem rotas inventadas. A normalização trata o `'/'` que o Nest grava para
  `@Controller()`/`@Get()` sem caminho.
- Todos os schemas compilam no Ajv 2020 em modo estrito; campos privados
  (`judgeToken`, `visibility` em caso público, campos extras em ações) são
  rejeitados; resultados incompletos preservam `percentage: null`.

## Limite de corpo HTTP

O parser JSON passou de 100 KB (padrão do Express) para 1 MB
(`JSON_BODY_LIMIT` em `setup-http.ts`), o mesmo valor do `client_max_body_size`
do proxy web. A maior questão válida pelos máximos dos DTOs tem ~500 KB de
texto e era recusada com 413 antes da validação. Acima de 1 MB a API responde
413 em JSON sanitizado; o React mostra mensagem própria para esse status.

## Fluxo HTTP completo com o motor real

`./scripts/test-backend-real` (opt-in, `npm run test:backend:real` dentro do
container) exige a stack Judge0 existente em execução e:

1. sobe PostgreSQL descartável em tmpfs com credenciais aleatórias e aplica as
   migrações;
2. sobe o proxy HTTP descartável `judge0-test` (nginx), único caminho do runner
   até a API do executor, sem acesso à rede, ao banco ou ao Redis do Judge0;
3. inicia a API em processo numa porta efêmera, cria dois professores sintéticos
   pelo mesmo serviço da CLI e executa `test/helpers/backend-contract-flow.ts`.

O fluxo valida **toda resposta** contra o schema estrito da operação e cobre:
cadastro/login de alunos, turmas/matrículas, questão com caso oculto, publicação
e republicação sem alterar a versão fixada na atividade, abertura/encerramento,
quatro programas (aceito, resposta errada, eco da entrada, erro de execução) com
vereditos e percentuais reais, idempotência do registro (201 repetido, 409 com
código diferente), despacho concorrente, ausência de CSRF (403), parâmetros
extras (400), acesso cruzado de colega/outro professor (404), privacidade dos
casos ocultos mesmo quando o programa ecoa a entrada, feedback privado só ao
autor, histórico próprio/docente, progresso com universo declarado,
revogação/reativação, nova tentativa recusada após encerramento, prática anônima
independente e logout.

A API é reiniciada no meio do fluxo, depois do despacho da primeira tentativa:
o app é fechado (pool, servidor e objetos em memória descartados) e outro sobe
em nova porta; a consulta seguinte conclui a avaliação só com o estado do
PostgreSQL. Falhas operacionais do motor (rejeição, envio incerto, erro) seguem
cobertas pelas integrações B12/B13 com Judge0 simulado; o fluxo real não as
provoca.

## Verificação e limites

- **521 testes rápidos em 20 suítes** (+8: 6 de contrato, 2 de limite de corpo)
  por `./scripts/api test`, com Prisma generate, typecheck e build em Docker.
- **212 integrações em 12 suítes** por `./scripts/api test-db`, com PostgreSQL
  descartável; a stack temporária foi removida.
- **Fluxo real aprovado:** 41/41 operações, 131 requisições, 9 execuções
  sintéticas no Judge0 real, retenção após reinício e privacidade confirmadas.
  O Judge0 foi religado só para a verificação e desligado em seguida.
- `contracts:check` e `contracts:verify` aprovados. No React: typecheck,
  Prettier e `nginx -t` aprovados; a suíte Playwright não foi executada nesta
  fatia (sem Node/Chromium no host).
- O contrato é mantido à mão em paralelo aos DTOs: o inventário pega rota
  faltando e o fluxo real pega deriva de resposta, mas divergência em campos de
  **entrada** só aparece se exercitada. O reinício é do app em processo, não do
  processo do sistema operacional. CI remota não executada.

Pendências da revisão de 15/12 (limite por IP atrás de proxy, cotas de uso do
executor, logs, tentativa não despachada no progresso e bloqueios por turma)
ficam no [plano ativo](BACKEND_NESTJS_TAREFAS.md), antes da B15. Evidência:
[B14.json](evidencias/B14.json).
