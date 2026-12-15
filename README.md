# CodeLab API

Backend educacional do TCC em **NestJS + TypeScript**, em repositório independente do [fork Judge0](https://github.com/sdavidbastos/judge0). O Judge0 executa as soluções; esta API controlará usuários, professores, turmas, atividades e resultados. Ensino superior, Linguagem de Programação 1, com Python 3 como primeira linguagem das soluções.

**Exercícios e atividades:** autoria B07/B08 com versões imutáveis, casos
públicos/ocultos e atividades B09 por turma estão disponíveis. A interface React
F03–F05 integra esses recursos em `../codelab-web`; a prática livre mantém seus
exemplos independentes.

O MVP usa HTTP direto ao Judge0, sem Redis/BullMQ ou worker próprios.
Estado das tarefas e próxima etapa: somente no [plano do backend](docs/tcc/BACKEND_NESTJS_TAREFAS.md).
B10 completa o transporte em lote, sem acrescentar envio avaliativo público.
B11 registra tentativas/rodadas, B12 despacha/consulta e B13 consolida resultados, feedback e acompanhamento autorizado.

## Executar com Docker

Na raiz de `codelab-api`:

```bash
./scripts/api up
./scripts/api ps
curl http://localhost:3001/api/health
curl http://localhost:3001/api/health/ready
```

`up` gera credenciais aleatórias uma única vez em `.local/nest-api.env`, inicia o PostgreSQL próprio, aplica as migrações, inicia a API e entrega os [exercícios padrão](#exercícios-padrão) aos professores que ainda não os têm. A porta é publicada somente em `127.0.0.1:3001`; o banco não publica porta. O projeto Compose é `tcc-nest-api`, preservando os serviços/volumes de Judge0 e do Rails antigo.

- `/api/health`: HTTP 200, `{"status":"ok","service":"codelab-api"}`; liveness do processo.
- `/api/health/ready`: HTTP 200, `{"status":"ok","database":"up"}` após consulta real; HTTP 503, `{"status":"unavailable","database":"down"}` se o banco não responde.

Readiness verifica a conexão ao PostgreSQL. O frontend React está em `../codelab-web`.

```bash
./scripts/api logs
./scripts/api db-status
./scripts/api migrate
./scripts/api stop
```

`stop` encerra somente a stack desta API e preserva o volume `tcc-nest-api_nest-postgres`. Credenciais novas não alteram senhas de um volume existente: se o volume existir e a configuração sumir, `up` recusa gerar outra e exige restaurá-la. Após editar fontes, execute `up` para reconstruir a imagem. Node/npm no host não são necessários para os comandos Docker; o script de configuração usa OpenSSL do host.

### Configuração

- Variáveis do processo da API: [`.env.example`](.env.example).
- Ajustes da stack Docker (porta, origens, proxies confiáveis, reconciliador, Judge0): [`infra/nest-api.env.example`](infra/nest-api.env.example), que vão em `.local/nest-api.env`.
- Seleção da stack pelo shell: `./scripts/api help`.

Um teste confere os dois exemplos contra o código e o Compose. Detalhes em [operação (B15)](docs/tcc/B15_OPERACAO.md#configuração).

### Backup e restauração

```bash
./scripts/api backup                 # .local/backups/codelab_nest-<UTC>.dump
./scripts/api restore <arquivo.dump> # confirmação interativa; --yes para automação
```

O dump contém contas, sessões e o código dos alunos: mantenha-o privado (o comando cria o arquivo com modo 600). Antes de restaurar, `restore` para a API e grava um backup de segurança. Depois restaura num banco provisório e só então troca o banco e aplica as migrações. Um dump corrompido não altera nada. Funciona também depois de perder volume e configuração. Os tokens do Judge0 e o token de acesso ao executor têm cuidados próprios, descritos em [operação (B15)](docs/tcc/B15_OPERACAO.md#backup-e-restauração), com logs, saúde, retenção e o estado do Rails.

## Testar

```bash
./scripts/api test       # tipos, build, ESLint, Prettier e Jest/Supertest sem rede externa
./scripts/api test-db    # PostgreSQL descartável, migrações e integração Prisma/HTTP
./scripts/api format     # aplica o Prettier (mesma configuração do web), sem Node no host
./scripts/test-recovery  # cópia descartável: reconstrói, faz backup, perde tudo e restaura
./scripts/ci             # tudo o que a CI roda: test, contratos, test-db e test-recovery
```

O segundo comando usa projeto temporário, credenciais temporárias e PostgreSQL em tmpfs; não usa os volumes nem as credenciais de desenvolvimento. Ao terminar, encerra somente esse projeto. Testes que simulam o provider de banco ficam separados da integração real. O controller de prova de DTO existe somente nos testes.

Com Node 24 (versão em `.node-version`) e npm:

```bash
npm ci --ignore-scripts
npm run db:generate
npm run check
```

Para iniciar sem Docker, forneça `DATABASE_URL` privada apontando ao PostgreSQL educacional, execute `npm run db:deploy`, `npm run build` e `API_PORT=3001 npm start`. O banco Compose não é publicado no host; use outro PostgreSQL local próprio ou a execução Docker acima. Para recompilação, use `npm run build:watch` e `npm run start:watch` em terminais distintos. Arquivos `.env` não são carregados implicitamente.

## Arquitetura e sequência

[Arquitetura](docs/tcc/ARQUITETURA.md), [tarefas B01–B15](docs/tcc/BACKEND_NESTJS_TAREFAS.md) e [skill NestJS](.agents/skills/tcc-backend-nestjs/SKILL.md).

NestJS 12.4.0, TypeScript 5.9.3, Prisma/client/adapter-pg 7.10.1 e PostgreSQL 16.15. Imagens Node/PostgreSQL fixadas por digest; dependências no lockfile próprio. Prisma Client é gerado em `src/generated/prisma`, ignorado no Git e compilado com a aplicação; a imagem runtime usa usuário `node`. Jest usa VM Modules somente no comando de testes, com aviso experimental do Node.

A migração inicial restringe o schema `public` ao proprietário, sem tabelas de domínio antecipadas. `PrismaService` mantém um client/pool por processo, limita conexões e prazos e desconecta no shutdown. Migrações usam `migrate deploy`, sem reset ou `db push`. Novas migrações devem ser revisadas antes de aplicar.

## Cadastro de alunos e professores — B04

Para cadastrar um aluno na API local, use este exemplo com dados de teste:

```bash
curl -i http://localhost:3001/api/users \
  -H 'Content-Type: application/json' \
  --data '{"name":"Aluno de Teste","email":"aluno@example.com","password":"SenhaDeTeste123!"}'
```

O endpoint retorna **201** com `id`, `name`, `email`, `role: "STUDENT"` e
`createdAt`. A senha do exemplo é pública e serve somente para teste local.
O cadastro não inicia sessão; use o login da B05. Não há listagem pública de usuários.

Nome: 2–120 caracteres, sem controles. E-mail: válido, até 254 caracteres,
normalizado para minúsculas e sem espaços nas extremidades; duplicação retorna
**409**, inclusive sob concorrência. Senha: 12–128 caracteres, sem ser composta
apenas de espaços; espaços/Unicode são preservados. Campos extras como `role`
e `passwordHash` retornam **400**.

Para criar um professor, com acesso administrativo ao Docker local:

```bash
./scripts/api create-teacher
```

O comando solicita nome/e-mail e senha com confirmação; a senha não aparece no
terminal nem é passada em argumentos. Para automação, aceita JSON por stdin
com esses três campos; arquivos com credenciais devem ficar em `.local/` com
permissão 600. A saída mostra somente os campos públicos. Se o e-mail já existir,
o comando falha sem promover, alterar senha ou sobrescrever a conta. Depois de
criar o professor, o comando lhe entrega os [exercícios padrão](#exercícios-padrão).

A migração B04 cria `User` e `UserRole`. Senhas usam scrypt assíncrono do Node,
salt aleatório e comparação de tempo constante. O hash não é retornado pela API
nem pelo comando. Detalhes e testes: [relatório B04](docs/tcc/B04_USUARIOS_CREDENCIAIS.md).

Repositório criado somente localmente. O workflow `.github/workflows/tests.yml` chama `./scripts/ci`, o mesmo comando local, mas ainda não roda em servidor remoto.

## Enviar código ao Judge0 pelo NestJS — E01

Com o Judge0 local iniciado, execute `./scripts/api up`. O script detecta a rede
`tcc-judge0_default` e conecta a API ao executor por HTTP usando um override
Compose. O banco educacional tem alias próprio `codelab-db`, evitando confusão
com o banco do executor. Sem essa rede, a API ainda inicia; para outro executor,
configure `CODELAB_JUDGE0_URL`. Sem URL configurada, envio retorna 503.

Desde a R1 as duas rotas exigem conta (qualquer papel). Entre como na
[B05](#login-e-sessões--b05), guardando o cookie em `JAR`, e envie o CSRF do
login em `X-CSRF-Token`:

```bash
curl -sS -b "$JAR" http://localhost:3001/api/executions \
  -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" \
  --data '{"sourceCode":"print(2 + 3)","expectedOutput":"5\n"}'
```

Retorna **202** com `id`, `state`, `language`, `result`, `errorCode` e `createdAt`.
Copie o `id` e consulte até concluir:

```bash
curl -sS -b "$JAR" http://localhost:3001/api/executions/ID_RETORNADO
```

Quando `state` for `COMPLETED`, `result.stdout` será `"5\n"` e o status será
`Accepted`. As saídas já são texto UTF-8, sem Base64 para o cliente. Sem
`expectedOutput`, Accepted indica execução sem erro, não acerto de exercício.

Campos aceitos: `sourceCode` (1–20000 caracteres, não vazio), `language`
(opcional, somente `python3`), `stdin` e `expectedOutput` (opcionais, até 10000
caracteres cada). String vazia é aceita como saída esperada; null não é aceito.
Campos internos como linguagem numérica, limites, rede, callback, token ou
identidade são rejeitados. Python 3 é descoberto pelo nome no executor.

`QUEUED`/`RUNNING` pedem nova consulta; `DISPATCH_UNCERTAIN`, `REJECTED` e
`ERROR` indicam problemas operacionais. Consulte novamente em falhas de leitura;
**não repita POST automaticamente**. Cada novo POST cria nova execução. Tokens
ficam no servidor, e o resultado final sobrevive ao reinício da API.

A prática pertence à conta que a enviou: outra conta recebe 404. Há uma
execução em andamento por conta e até 120 por 15 minutos; acima disso, 429 com
`retryAfterSeconds`. Não representa entrega a professor, avaliação com bateria
oculta ou histórico por aluno. Limites, rede Docker, configuração privada e evidências estão no
[relatório E01](docs/tcc/E01_EXECUCAO_HTTP.md).

## Interface React do MVP

A interface está no repositório local independente [codelab-web](../codelab-web/README.md). Com esta API e o Judge0 ativos, execute `./scripts/web up` na raiz do frontend e abra http://localhost:5173. F01 entregou a prática antes do login; desde a R1 ela exige entrar na conta.

## Login e sessões — B05

O backend já oferece `GET /api/auth/csrf`, `POST /api/auth/login`,
`GET /api/auth/me` e `POST /api/auth/logout`. Faça o primeiro GET com o cookie
jar habilitado; envie o CSRF retornado no header `X-CSRF-Token` do login,
junto de `email`/`password` no JSON. O login renova o cookie e o CSRF.
Use o novo CSRF nas próximas mutações protegidas. Sessão HttpOnly persistida
no PostgreSQL, expiração absoluta de oito horas por padrão e logout revogável.

`POST /api/auth/password` troca a senha da conta logada (U01). Recebe
`currentPassword` e `newPassword` (12 a 128 caracteres) com o CSRF atual. A troca
encerra todas as sessões da conta e devolve uma sessão nova, com cookie e CSRF
novos. Senha atual errada recebe 403 com `error: "CURRENT_PASSWORD_MISMATCH"`;
o limite é de 5 tentativas por conta a cada 15 min. Detalhes no
[guia U01](docs/tcc/U01_TROCA_SENHA.md).

F02 já integra login e sessões no React, e a F09 integra a troca de senha. Desde
a R1, a prática E01/F01 também exige login. Configuração, sequência de chamadas e verificação estão no
[guia B05](docs/tcc/B05_SESSOES_AUTORIZACAO.md).

## Preencher e cadastrar questões — Q01

Edite `docs/tcc/examples/question.json` com título, enunciado, descrições de
entrada/saída, objetivo, restrições, código inicial e casos de teste. No cliente
HTTP com cookie jar, faça login como professor pela B05 e envie:

```http
POST /api/questions
Content-Type: application/json
X-CSRF-Token: <CSRF retornado pelo login>
```

Use o conteúdo do arquivo como corpo JSON. O retorno **201** contém `id`, estado
`DRAFT` e os casos salvos. O cookie é enviado pelo cliente. Consultas usam GET;
edição PATCH, publicação POST `/api/questions/:id/publish` e exclusão DELETE
requerem também CSRF. Todas as rotas exigem professor e se restringem às suas
questões, inclusive busca, paginação e questões publicadas. Outra autoria → 404.

Versões publicadas ficam imutáveis. Para revisar o mesmo exercício, use POST
`/api/questions/:id/draft`, edite por PATCH e publique a próxima versão.
Rascunho sem casos pode ser salvo, mas a publicação exige ao menos um caso.
`DELETE /api/questions/:id` exclui somente rascunhos que nunca foram publicados. A lista aceita `page`,
`pageSize` (máximo 50), `status=DRAFT|PUBLISHED` e busca por título `search`.
Questões anteriores à B05 ficam preservadas sem autor e fora do acesso docente
até atribuição administrativa explícita; não são apropriadas automaticamente.

Todos os casos desta fase são exemplos **públicos**; não há casos ocultos.
Cadastrar/publicar não executa código ou cria atividade para uma turma.
A execução de bateria e a ligação da tela React ao catálogo persistido ficam
para etapas posteriores. Contratos de conteúdo: [Q01](docs/tcc/Q01_CADASTRO_QUESTOES.md).

## Turmas e matrículas — B06

Com sessão docente B05 e `X-CSRF-Token` atual:

- `POST /api/classrooms`, com `name` e `description` opcional, cria turma com
  responsabilidade derivada da sessão. `PATCH /api/classrooms/:id` edita esses campos.
- `POST /api/classrooms/:id/enrollments`, com `{ "email": "aluno@example.test" }`,
  matricula um aluno já cadastrado. Matrícula ativa duplicada retorna 409.
- `GET /api/classrooms/:id/enrollments` lista participantes ativos somente para
  o responsável. Use `student.id` no DELETE da mesma rota para revogar o vínculo.
  A linha é preservada; nova matrícula reativa o mesmo ID.
- `GET /api/classrooms` lista as próprias turmas docentes ou as matrículas ativas
  do aluno. `GET /api/classrooms/:id` aplica o mesmo vínculo. Outra turma → 404.

As duas listas são paginadas (`page`, `pageSize`, máximo 50); a de turmas aceita
`search` por nome. Contagens são restritas ao ator. Alunos não recebem dados dos
colegas, e as mutações exigem cookie/CSRF. A interface React continua na etapa
própria; a prática mantém seu contrato próprio.

Contrato, campos e exemplos no [guia B06](docs/tcc/B06_TURMAS_MATRICULAS.md).

## Exercícios e versões — B07

A API Questions agora publica snapshots numerados e independentes de conteúdo,
casos públicos, linguagem e limites. POST `/:id/publish` produz a versão seguinte;
repetição enquanto PUBLISHED não duplica o histórico. GET `/:id/versions` lista
resumos paginados e GET `/:id/versions/1` recupera a primeira publicação.
POST `/:id/draft` abre edição sem alterar as versões anteriores. Todas as rotas
exigem o professor autor; mutações também exigem o CSRF B05.

Criação/PATCH aceitam limites inteiros explícitos: `cpuTimeLimitSeconds` 1–2,
`wallTimeLimitSeconds` até 5 (pelo menos CPU), `memoryLimitKb` 16384–128000.
Padrões: 2/5/128000. Linguagem: Python 3. São metadados para a avaliação futura;
a prática E01 mantém seus limites e seu contrato. Publicações Q01 anteriores
foram preservadas como versão 1, sem atribuir automaticamente os registros sem autor.

[Contrato, migração e evidências B07](docs/tcc/B07_EXERCICIOS_VERSOES.md).
A interface React dessas rotas fica em `../codelab-web`.

## Casos públicos/ocultos e comparação — B08

Cada caso aceita `visibility: "PUBLIC" | "HIDDEN"`; omissão em criação conserva
PUBLIC. `comparisonPolicy` usa `judge0_text_rstrip_v1`: comparação textual
compatível com Ruby, ignorando sufixos ASCII por linha/final, preservando espaços
iniciais/internos e sem tolerância numérica. Política e visibilidade ficam no
snapshot. Publicar exige ao menos um exemplo público e até 20 casos no total.

GET `/api/questions/:id/versions/:versionNumber/preview` mostra a projeção sem
casos ocultos, exclusivamente ao professor autor. Acesso do aluno depende das
atividades B09, integradas ao React pela F05. Atualizar uma bateria já oculta exige visibilidade
explícita em todos os casos, evitando conversão silenciosa por clientes antigos.

F04 integra seleção de visibilidade e prévia no React sobre a autoria F03. Não enviar casos ocultos para
a prática E01. [Contrato, migração e evidências](docs/tcc/B08_CASOS_COMPARACAO.md).

## Atividades por turma — B09

POST `/api/classrooms/:classroomId/activities` cria uma atividade com `title`,
`description` opcional e `questionVersionId` (UUID do snapshot B07, não do editor).
Professor precisa ser responsável pela turma e autor da versão. A atividade
começa DRAFT; POST `/api/activities/:id/open` abre e `/:id/close` encerra, sem
campos no corpo. Encerramento é terminal; repetições preservam as datas.

GET `/api/classrooms/:classroomId/activities` lista/pagina/filtra; GET
`/api/activities/:id` retorna os detalhes e somente os casos públicos da versão.
Alunos com matrícula ativa consultam OPEN/CLOSED; DRAFT e recursos de outra turma
ficam inacessíveis. Revogar matrícula retira o acesso. Versões novas do exercício
não alteram atividades existentes. Sessão e CSRF seguem B05.

F05 integra atividades no React. Envio de soluções e avaliação são etapas posteriores.
[Contrato, migração e evidências B09](docs/tcc/B09_ATIVIDADES.md).


## Adapter HTTP Judge0 — B10

`Judge0Module` exporta a porta interna de metadados, envio e consulta de lotes
com até 20 itens. Preserva aceitações/rejeições parciais, associa consultas por
token e mantém falhas operacionais separadas dos vereditos de programa. Não há
retry automático de POST ou nova rota pública de lote. E01 mantém seu contrato.

```bash
./scripts/test-judge0-real
# equivalente: npm run test:judge0:real
```

Esse comando opt-in exige o Judge0 já iniciado e **cria seis execuções sintéticas
reais**, além de verificar um item rejeitado. Não usa o PostgreSQL educacional
ou credenciais de desenvolvimento; não faz parte dos testes normais/CI. As suítes
normais usam motor HTTP simulado e banco descartável separadamente.
[Contrato, configuração e evidências B10](docs/tcc/B10_ADAPTER_JUDGE0.md).

## Tentativas e rodadas — B11

Aluno com matrícula ativa registra código de uma atividade OPEN por
`POST /api/activities/:activityId/attempts`, enviando somente `requestId` (UUID
da intenção de registro) e `sourceCode`, com sessão e CSRF. O mesmo UUID/código
recupera a mesma tentativa, inclusive depois do encerramento; outro código com
a mesma chave retorna 409. Novo registro em atividade encerrada retorna 409.

A gravação inclui rodada 1 e todos os casos da versão, em transação. GET
`/api/attempts/:id` permite ao aluno proprietário ativo ou professor da turma
recuperar código e metadados das rodadas, sem tokens ou dados/resultados ocultos.
Não há edição/exclusão, despacho, percentual ou tela React de envio nesta fatia.
B12 liga o registro ao adapter B10 por HTTP em operações explícitas.
[Contrato, migração e evidências B11](docs/tcc/B11_TENTATIVAS_RODADAS.md).

## Envio e consulta de tentativas — B12

Depois do registro B11, aluno com matrícula ativa solicita POST
`/api/attempts/:id/dispatch`, com corpo vazio, cookie e CSRF. A API reserva a
rodada no banco, envia um único lote ao Judge0 e salva confirmações por caso.
Repetição desse comando não reenvia código. GET `/api/attempts/:id/evaluation`
consulta/persiste tokens conhecidos, com autorização do aluno proprietário ou
professor da turma e frequência limitada por rodada no PostgreSQL.

O resumo contém READY/PROCESSING/FINISHED/INCOMPLETE, `canDispatch` e
`pollAfterMs`, sem tokens, resultados brutos, dados ocultos ou percentual.
FINISHED significa que todos os resultados técnicos foram persistidos,
inclusive eventuais respostas incorretas. Casos incertos/operacionais mantêm
INCOMPLETE; nova intenção exige outra tentativa explícita, se a atividade ainda
estiver aberta. B13 consolidará a avaliação e projetará feedback autorizado.
[Contrato, migração e evidências B12](docs/tcc/B12_ENVIO_CONSULTA.md).

## Resultados, histórico e acompanhamento — B13

GET `/api/attempts/:id/results` recupera código, rodada atual, consolidação e
feedback da tentativa própria ou da turma docente autorizada. Uma rodada
anterior é consultável em `/:id/runs/:runNumber/results`. Percentual final só
existe com todos os casos previstos conhecidos e sem falha operacional; caso
contrário é null. Alunos recebem apenas feedback público, com contagens totais
p/n; o responsável que também é autor pode revisar os casos ocultos. Tokens
nunca são retornados.

GET `/api/activities/:id/attempts` lista o histórico próprio paginado. Professores
usam GET `/api/classrooms/:id/attempts`, com activityId/studentId/attemptId, e
GET `/api/activities/:id/progress` para a última tentativa elegível de cada aluno
ativo, incluindo quem não enviou. Os indicadores declaram universo, janela e
denominadores; paginação/filtro de categoria não mudam esses denominadores.
São consultas do estado persistido, sem enviar/consultar código no Judge0.
[Contrato, critérios e evidências B13](docs/tcc/B13_CONSOLIDACAO_CONSULTAS.md).

## Contrato público e fluxo integrado — B14

`GET /api/openapi.json` serve o contrato OpenAPI 3.1. Os artefatos do pacote local
`@codelab/api-contract` (somente tipos) ficam em `contracts/`:

```bash
npm run contracts:generate   # build + openapi.json/index.d.ts
npm run contracts:check      # falha se os artefatos divergirem da fonte
npm run contracts:verify     # empacota e compila um consumidor isolado
./scripts/test-backend-real  # fluxo HTTP completo com o Judge0 real (opt-in)
```

O último comando exige o Judge0 já iniciado, sobe PostgreSQL descartável e um
proxy HTTP descartável até o executor, e **cria nove execuções sintéticas
reais**. Valida todas as operações (42 desde a U01) contra o contrato, inclusive após reinício da
API. Não usa o banco ou as credenciais de desenvolvimento; não faz parte dos
testes normais/CI. O corpo JSON aceita até 1 MB.
[Contrato e evidências B14](docs/tcc/B14_CONTRATO_INTEGRACAO.md).

## Prontidão para sala — R1

- **Endereço real:** `TRUST_PROXY_HOPS` diz quantos proxies ficam à frente da
  API (padrão 0; o compose usa 1, o nginx do web). Os limites usam o endereço
  que o último proxy confiável anexou, nunca um escolhido pelo cliente.
- **Limites (15 min):** 200 sessões novas, 100 logins e 60 cadastros por
  endereço; 5 logins por e-mail; 120 execuções de prática por conta.
- **Cota de tentativas:** por aluno e atividade, uma rodada em andamento (até
  120 s após o despacho) e 30 s entre envios de código novo. Repetir o mesmo
  `requestId` continua sendo leitura.
- **429:** corpo com `retryAfterSeconds` e cabeçalho `Retry-After` (contrato 0.2.0).
- **Logs:** falhas 5xx e 429 geram uma linha JSON com rota, status, classe e
  código do erro, sem mensagens, código de aluno, casos ou tokens.

## Progresso e concorrência — R2

- **Reconciliador:** `EVALUATION_RECONCILER_MS` (padrão 5000; 0 desliga; compose
  `CODELAB_EVALUATION_RECONCILER_MS`) conclui avaliações de quem fechou a aba,
  pela mesma reserva da consulta do aluno. Nunca despacha nem repete envio.
- **`NOT_DISPATCHED`:** tentativa registrada e nunca enviada não esconde a
  anterior no progresso docente; conta em `notDispatched` (contrato 0.3.0).
- **Bloqueios:** turma e atividade em `FOR SHARE`, matrícula do aluno em
  `FOR NO KEY UPDATE`; colegas não esperam uns pelos outros.
- **Carga:** `./scripts/api test-load` simula 40 alunos (`CODELAB_LOAD_STUDENTS`
  muda) com PostgreSQL descartável e executor simulado.
  [Entrega e medições R2](docs/tcc/R2_PROGRESSO_CONCORRENCIA.md).

A migração `20261215000100_practice_owner` vincula a prática à conta; execuções
anônimas antigas ficam preservadas e inacessíveis. Aplique com `./scripts/api up`.
[Entrega e evidências R1](docs/tcc/R1_PRONTIDAO_SALA.md).

## Exercícios padrão

Todo professor recebe, como exercícios próprios já publicados (versão 1), seis
exercícios introdutórios de Python com 3 casos públicos e 3 ocultos cada:
converter Celsius para Fahrenheit, área do triângulo, média de três notas,
cálculo de IMC, par ou ímpar e segundos em H:MM:SS. Servem para criar atividades
de imediato e podem ser revisados como qualquer exercício.

```bash
./scripts/api starter-questions   # também roda no fim de `up` e de `create-teacher`
```

O comando é idempotente e imprime só contagens. Cada cópia guarda a chave do
catálogo (`Question.starterKey`, interna à API), por isso renomear ou revisar
uma cópia não faz o exercício voltar. Se o professor já tem um exercício com o
mesmo título, ele é marcado como entregue, não duplicado. Cada professor recebe
o conjunto inteiro numa transação; uma falha não deixa cópia parcial.

O catálogo fica em `src/modules/starter-questions/starter-questions.catalog.ts`.
Mudar uma entrada não altera cópias já entregues; uma entrada nova chega a todos
os professores no próximo `up`. `test/starter-questions-catalog.spec.ts` valida
cada entrada como `POST /api/questions` e confere toda saída esperada com um
oráculo independente; a comparação é textual, então as saídas têm número fixo
de casas decimais e as entradas evitam empates de arredondamento. A migração
`20261215000200_starter_questions` acrescenta a chave, única por autor.
