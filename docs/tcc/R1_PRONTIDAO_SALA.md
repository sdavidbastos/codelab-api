# R1 — prontidão para sala

Entrega de 15 de dezembro de 2026, primeiro ajuste da revisão arquitetural de
B01–B14. Prepara a API para uma turma usando a plataforma ao mesmo tempo:
limites pelo endereço real atrás do proxy, cota de avaliação por aluno, prática
com conta e logs de falha sem dados sensíveis. Não é teste de carga (R2).

## Decisões do usuário

- **Cota de tentativas:** por aluno e atividade, no máximo **uma rodada em
  andamento** e **30 s entre envios** de código novo.
- **Prática exige login:** `POST/GET /api/executions` passam a exigir conta, de
  qualquer papel, sempre. A API não distingue localhost atrás do proxy, por isso
  não há exceção local. Isso substitui a decisão anterior de prática anônima
  (E01/F01) e é reversível.

## Endereço real atrás do proxy

Antes da R1, todos os usuários chegavam com o endereço do nginx/Vite. O limite
de 30 logins a cada 15 minutos valia, na prática, para a plataforma inteira.

- `TRUST_PROXY_HOPS` (0–3, padrão **0**) informa quantos proxies ficam à frente
  da API. O Express recebe uma contagem de saltos, nunca `true`. O endereço usado
  é o que o último proxy confiável anexou ao `X-Forwarded-For`. Entradas mais à
  esquerda, escolhidas pelo cliente, são ignoradas.
- `infra/compose.api.yml` usa **1** (o nginx do web anexa o cliente com
  `$proxy_add_x_forwarded_for`). A porta 3001 é publicada só em 127.0.0.1. Com
  outro proxy TLS à frente do nginx, use 2.

## Limites por janela

Janelas fixas de 15 minutos, gravadas no PostgreSQL (`RateLimitService`,
compartilhado). O incremento é atômico e sobrevive a reinícios. A tabela
continua `AuthRateLimit` e guarda só `sha256(regra:identidade:janela)`.

| Regra | Identidade | Máximo | Observação |
| --- | --- | --- | --- |
| Nova sessão anônima (`GET /auth/csrf`) | endereço | 200 | Reutilizar sessão válida não conta. |
| Login | endereço | 100 | |
| Login | e-mail | 5 | Proteção contra tentativa de senha. |
| Cadastro (`POST /users`) | endereço | 60 | Conta antes de derivar a senha (scrypt). |
| Prática (`POST /executions`) | conta | 120 | Além de uma execução em andamento. |

Os limites por endereço foram dimensionados para uma turma de cerca de 40 alunos
atrás de um único NAT de escola; o limite por e-mail continua sendo a barreira
contra força bruta.

## Cota de tentativas

- **Registro de código novo** (`POST /activities/:id/attempts`): 429 se o aluno
  tem rodada em andamento na atividade (caso `DISPATCHING`, `QUEUED` ou
  `RUNNING`, despachada há menos de 120 s) ou se a última tentativa tem menos de
  30 s. Repetição do mesmo `requestId`/código é leitura e fica isenta.
- **Despacho** (`POST /attempts/:id/dispatch`): 429 se outra rodada do aluno na
  mesma atividade está em andamento, o que cobre uma tentativa `READY` antiga
  despachada depois.
- As verificações rodam sob o bloqueio de `Classroom` que registro (B11) e
  despacho (B12) já usavam: duas requisições simultâneas do mesmo aluno não
  passam juntas, sem novo bloqueio.
- O limite de 120 s existe porque o estado só avança quando alguém consulta.
  Uma rodada abandonada (aba fechada) deixa de bloquear depois desse prazo, que
  cobre 20 casos × 5 s de tempo de parede mesmo com um único worker.
- A cota vale por atividade: com várias atividades abertas, o aluno pode ter uma
  rodada em cada.
- A política é injetada (`ATTEMPT_QUOTA`). Os testes de B11/B13 usam cota zero;
  a cota real é verificada no conjunto B12 e no fluxo com o Judge0 real.

## Prática com conta

- `SessionGuard` nas duas rotas; o POST também verifica origem e CSRF.
- Migração `20261215000100_practice_owner`: `CodeExecution.userId` (FK
  `RESTRICT`, anulável), `nextPollAt` e índice `(userId, createdAt)`. Execuções
  anônimas anteriores ficam preservadas com `userId` nulo e inacessíveis: o GET
  lê só execuções do dono, e qualquer outra resposta é 404.
- Uma execução em andamento por conta (limite de 60 s), serializada por
  `SELECT … FROM "User" … FOR NO KEY UPDATE`. Esse bloqueio não impede as
  verificações de chave estrangeira de sessões e matrículas.
- 120 execuções a cada 15 minutos por conta. Quando a própria cota recusa, o
  incremento é desfeito na mesma transação.
- O Judge0 é consultado no máximo uma vez a cada 500 ms por execução
  (`nextPollAt`), qualquer que seja o ritmo do cliente.

## Respostas 429

Corpo `{statusCode, message, error, retryAfterSeconds}` e cabeçalho
`Retry-After` com o mesmo valor, em segundos arredondados para cima. Em cotas de
"em andamento", o valor é o limite superior. O contrato passou a **0.2.0**:
`retryAfterSeconds` no schema `Error`, cabeçalho documentado nas 429 e prática
protegida por sessão.

## Filtro global e logs

- `ApiExceptionFilter` registra uma linha JSON por falha 5xx (`error`) e por 429
  (`warn`): `event`, `method`, `route` (padrão da rota, sem IDs ou consulta),
  `status`, `error` (classe) e `code` (Prisma/sistema). Nunca registra
  mensagens, corpo, URL, código de aluno, casos ou tokens: mensagens de driver
  podem citar valores armazenados.
- Erro inesperado vira 500 opaco, sem stack no log. Erros do parser (413, JSON
  inválido) mantêm a mensagem genérica e não são registrados.
- Os 503 sanitizados dos serviços e do adapter Judge0 agora carregam `{ cause }`,
  de onde o filtro extrai classe e código.

## Interface web

- A prática passa pela mesma verificação de sessão das outras páginas; sem
  conta, mostra o login.
- O cliente da prática usa o `call` do `AuthProvider`: CSRF, e 401 volta ao
  login com o rascunho preservado.
- 429 aparece como "Execução não iniciada", com o tempo de espera, sem reenvio.
- Rascunhos e últimas execuções ficam por conta (`codelab-react:v2:<id>:`), para
  um computador de laboratório compartilhado. Entradas anônimas v1 deixam de ser
  lidas.
- `npm run test:real` exige `CODELAB_REAL_EMAIL`/`CODELAB_REAL_PASSWORD` de uma
  conta existente na stack ativa; o teste não cria contas.

## Verificação

| Verificação | Resultado |
| --- | --- |
| `./scripts/api test` (Docker, sem rede no Jest) | **535/535**, 22 suítes (eram 521) |
| `./scripts/api test-db` (PostgreSQL tmpfs) | **224/224**, 12 suítes (eram 212) |
| `./scripts/test-backend-real` (Judge0 real) | 41/41 operações, 137 requisições, 9 execuções reais |
| Migrações × `schema.prisma` (`prisma migrate diff`, banco descartável) | sem diferença |
| `contracts:check` / `contracts:verify` | 0.2.0 aprovado / consumidor isolado aprovado |
| Web: `tsc`, Prettier, `vite build` | aprovados |
| Web: Playwright simulado (Chrome do host) | **89/89** (eram 85) |

O fluxo real afirma os 429 da cota (espera `retryAfterSeconds` entre as quatro
tentativas), a prática exigindo sessão, a cota de prática e o 404 de execução
alheia. O Judge0 existente foi ligado só para essa verificação e desligado em
seguida. `npm run test:real` do web não foi executado: exige uma conta da stack
de desenvolvimento. Evidências em [R1.json](evidencias/R1.json).

## Limitações

- Não há teste de carga com a turma inteira; fica para a R2.
- Rodada não consultada continua `QUEUED` até alguém consultá-la. A cota só
  limita o bloqueio a 120 s. Atualizar sem o navegador do aluno é decisão da R2.
- Uma turma muito grande atrás de um único NAT ainda pode atingir os limites
  por endereço; os valores são constantes ajustáveis no código.
- Logs vão para a saída padrão, sem agregação.
- Rascunhos em `localStorage` continuam legíveis por quem acessa o perfil do
  navegador.
