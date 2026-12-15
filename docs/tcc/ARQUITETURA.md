# Arquitetura vigente — repositórios separados

Decisão do usuário em 7 de novembro de 2026: manter **um repositório para Judge0 e outro para NestJS**. Essa decisão substitui a proposta anterior de monorepo. O novo repositório foi criado somente localmente, conforme confirmado pelo usuário.

```text
TCC/
  judge0/         # Git existente do fork; executor Ruby e seus testes
  codelab-api/    # Git próprio; backend NestJS, Prisma, Docker, CI e documentação
  codelab-web/    # Git próprio; interface React, editor e proxy /api
```

A cópia Rails anterior, `codelab/`, ficou preservada durante a transição e foi
apagada em 15/12/2026 a pedido do usuário ([registro](RETIRADA_RAILS_MVP.md)).

Atualização F01: o usuário solicitou a interface e ela foi criada no terceiro repositório local independente `../codelab-web`, com React/TypeScript, Vite e CodeMirror. A tela de prática consome somente o NestJS via proxy `/api`; não implementa login/turmas. Contratos públicos serão derivados/verificados contra OpenAPI e distribuídos como artefatos versionados. Nenhum repositório importa fontes ou modelos Prisma por caminho relativo do outro.

## Backend

Monólito modular NestJS/TypeScript organizado por funcionalidade, com API HTTP e PostgreSQL próprios. O usuário adiou Redis/BullMQ, worker e outbox para depois do MVP; B03 não bloqueia as funcionalidades educacionais. Controllers cuidam de transporte e delegam aos serviços/casos de uso. DI conecta as fronteiras; repositories, estratégias e portas são introduzidos quando protegem regras/transações ou integrações reais.

```text
src/
  config/             # ambiente validado sem exposição de valores
  database/           # provider Prisma e ciclo de vida do pool
  modules/health/     # liveness e readiness de banco
  modules/users/      # cadastro de aluno e credenciais
  modules/auth/       # sessões, CSRF e limitação persistida
  modules/questions/  # autoria, versões, casos públicos/ocultos e prévia
  modules/classrooms/ # turmas e ciclo de matrícula/revogação
  modules/activities/ # distribuição de versões, estado manual e acesso por vínculo
  modules/attempts/   # código imutável, rodadas e reservas de casos
  modules/executions/ # prática local: envio e consulta
  integrations/judge0/# port e adapter HTTP do executor
  cli/                # criação administrativa de professor
  generated/prisma/   # gerado/ignorado; compilado no build
  app.module.ts
  setup-http.ts
  main.ts
prisma/               # schema e migrações revisadas
infra/                # Compose próprio e stack de teste descartável
```

PostgreSQL educacional é fonte de verdade. Prisma usa `adapter-pg`, conexão validada, pool limitado e shutdown. O papel da API é proprietário somente do banco próprio, sem superuser/criação de bancos/papéis. O usuário administrativo do PostgreSQL é exclusivo de inicialização/operação e não é passado à API.

`/api/health` é liveness; `/api/health/ready` consulta o banco e retorna 503 sanitizado na falha. API continua respondendo durante indisponibilidade do banco. O Compose aguarda banco saudável e migração bem-sucedida antes da API. E01 integra envio/consulta unitários; B10 completa o adapter HTTP com lotes parciais. B11 registra tentativas/rodadas; B12 despacha/consulta; B13 consolida e projeta resultados/histórico/progresso.

## Avaliação e identidade

O navegador fala com o NestJS; somente o Judge0 executa soluções, por HTTP e com isolamento/limites do motor. A API não consulta bancos/Redis do executor. Identidade/papel derivam do servidor; sessão B05 em cookie HttpOnly com expiração/revogação e CSRF. Autorização por recurso/turma é obrigatória além do papel.

B04 implementada: `User` com UUID, nome, e-mail único/normalizado, hash de senha,
papel `STUDENT`/`TEACHER` e timestamps. `POST /api/users` cria somente alunos;
professor é criado pela CLI administrativa, sem promoção automática de conta
existente. DTO compartilhado pelo HTTP e CLI, controller pequeno, serviço com
seleção explícita dos campos públicos e provider de hash. B05 acrescentou sessão/login; não há listagem pública de usuários. [Relatório B04](B04_USUARIOS_CREDENCIAIS.md).

E01, antecipada pelo usuário antes da autenticação: `POST /api/executions`
recebe código Python 3, stdin e esperado opcional; `GET /api/executions/:id`
consulta e persiste o resultado. `CodeExecution` guarda código/entrada, linguagem
descoberta, token privado, estado e resultado selecionado. Nenhuma rota retorna
token ou código armazenado. É prática local sem aluno/atividade, sem bateria
oculta e sem percentual/nota. O cadastro e as novas rotas seguem publicados
somente em localhost; B05 já oferece sessões/autorização. Desde a R1, por decisão
do usuário, a prática exige conta e cada execução pertence a ela (ver R1).

O adapter implementa `Judge0Port` e controla URL, autenticação do executor,
linguagem, Base64/UTF-8, campos consultados e limites. O serviço persiste antes
do POST, não reenvia envios incertos e usa transições condicionais para que um
GET atrasado não sobrescreva resultado concluído. Resultado final é servido do
PostgreSQL. O [relatório E01](E01_EXECUCAO_HTTP.md) distingue mocks e execução real.

Versões publicadas e tentativas são imutáveis. Casos ocultos, seus gabaritos/saídas/erros e tokens do Judge0 ficam restritos ao servidor e ao docente autorizado. Projeções públicas são explícitas; código que imprime a entrada também não pode revelar casos ocultos.

No fluxo mínimo planejado, o NestJS registra tentativa/casos no PostgreSQL, envia diretamente ao Judge0 e salva os tokens privados. A interface consulta o NestJS, que busca e persiste os resultados por HTTP. Fechar a página não cancela execuções já aceitas pelo Judge0. Desde a R2, um reconciliador periódico em processo atualiza essas rodadas pela mesma reserva da consulta. Não iniciar tarefas soltas em memória após responder como substituto de um worker.

SQL e HTTP não são uma transação atômica. Se a API cair durante o envio, pode haver aceitação incerta: guardar esse estado, preservar tokens conhecidos e exigir ação explícita para novo envio, sem retry cego. O MVP não promete recuperação automática de despacho; o reconciliador da R2 só consulta tokens já confirmados. Falhas operacionais/estados desconhecidos impedem percentual final; nunca remover casos do denominador. O domínio detalhado está na [referência da skill](../../.agents/skills/tcc-plataforma-typescript/references/dominio-e-avaliacao.md).

Público confirmado: LP1 no ensino superior, soluções Python 3 por stdin/stdout, testes de peso igual e feedback formativo sem nota oficial. IA, ranking, plágio e coleta com pessoas não fazem parte do MVP autorizado.

## Transição e evidência

A API foi extraída do fork preservando os fontes e um snapshot privado da estrutura anterior. Git/histórico/remotos e os volumes anteriores do executor/Rails permanecem preservados. O novo repositório tem seu lockfile, Dockerfile, CI e skills próprios. O projeto Compose da API mantém seu nome para substituir o container B01 sem criar duas APIs concorrentes.

Seguir a [lista ativa](BACKEND_NESTJS_TAREFAS.md), uma tarefa por vez; o estado das tarefas fica só nela. A preparação do backend precede React; testes antigos Rails e mocks do protótipo não comprovam a implementação NestJS. Testes rápidos não usam bancos e a integração usa apenas `TEST_DATABASE_URL` no PostgreSQL descartável. A CI é `./scripts/ci`, a mesma localmente e no workflow, ainda sem execução remota.

Fontes de implementação: [Prisma Client 7](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/generating-prisma-client), [PostgreSQL/adapter-pg](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql), [migrations](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production) e [módulos Nest](https://docs.nestjs.com/modules).

## Sessões e autoria — B05

`AuthSession` persiste apenas o hash do token aleatório do cookie HttpOnly,
com usuário opcional no bootstrap CSRF e expiração absoluta. Login consome a
sessão anterior e grava a nova em transação; logout a revoga. CSRF HMAC ligado
à sessão é exigido em login/logout e nas mutações protegidas. Origem é validada
contra configuração explícita, sem CORS com credenciais. `AuthRateLimit` usa
incrementos atômicos e janelas fixas em PostgreSQL, sem Redis/worker.

`SessionGuard` consulta identidade/papel no servidor. `Questions` exige TEACHER
e filtra cada operação/lista por `authorId` da sessão. Questões antigas foram
preservadas com autor nulo, sem atribuição implícita a qualquer conta. E01/F01
mantinham prática anônima até a R1. Login visual e autorização por matrícula/atividade são
etapas posteriores. [Contrato, configuração e testes B05](B05_SESSOES_AUTORIZACAO.md).

## Turmas e vínculos — B06

`ClassroomsModule` reúne controllers/serviços separados de turmas e matrículas,
com sessão/CSRF B05 e Prisma. `Classroom.teacherId` é derivado do ator docente.
`Enrollment` possui vínculo único por turma/aluno, revogação sem exclusão e
reativação da mesma identidade. FKs restritivas preservam relações.

Professor administra somente suas turmas. Aluno consulta somente aquelas com
matrícula ativa e não acessa a lista de colegas. Listas filtram vínculo no banco,
antes de paginar/contar, com snapshot RepeatableRead para itens e total.
Matrícula/revogação bloqueiam a turma em transação com filtro de responsabilidade,
serializando concorrência e sem criar filas/worker.

A matrícula é manual, pelo e-mail de conta STUDENT existente. Não há autoinscrição,
transferência ou exclusão de turma nesta fatia. E01/F01 não dependem de turma.
B06 conclui a API, não as telas React da T08. [Contrato e verificação](B06_TURMAS_MATRICULAS.md).

## Exercícios e publicação — B07

Q01 foi evoluída preservando `Question` e suas rotas. O agregado mantém o editor
DRAFT/PUBLISHED e a última numeração; `QuestionVersion`/`QuestionVersionTestCase`
guardam snapshots independentes de conteúdo, limites CPU/parede/memória e casos
públicos ordenados. A API não atualiza nem exclui versões publicadas. Revisar
requer abrir explicitamente um novo rascunho; referências futuras de atividades
apontam ao UUID da versão, nunca ao conteúdo atual do editor.

Edição, abertura e publicação bloqueiam a mesma linha por autor e transacionam
conteúdo/casos/numeração. Repetir publicação PUBLISHED é idempotente. FKs
restritivas preservam o histórico. A migração cria versão 1 para publicações
Q01 anteriores, preservando datas e autor nulo; rascunhos não são publicados.
B08 acrescenta casos ocultos, comparador e projeções, conforme contrato próprio. [Contrato B07](B07_EXERCICIOS_VERSOES.md).

A interface React (`../codelab-web`) consome essas rotas. O backend mantém a autoridade
sobre versões, propriedade e limites, sem importar fontes entre checkouts.

## Casos e política textual — B08

Rascunhos e snapshots guardam PUBLIC/HIDDEN e a política `judge0_text_rstrip_v1`.
O comparador puro reproduz a remoção de sufixos ASCII por linha/final de Ruby,
sem comparação numérica ou normalização Unicode. Publicar exige ao menos um
exemplo público; política e visibilidade anteriores permanecem no snapshot.

A prévia de versão seleciona PUBLIC no banco e aplica uma lista explícita de
campos no servidor, sem IDs, valores, posições ou explicações dos ocultos.
Sua rota exige professor autor e não concede acesso ao aluno; B09 deve aplicar
vínculo por atividade/matrícula antes de reutilizar a projeção. Nenhuma resposta
Questions deve ser armazenada em cache. Resultados de tentativas e diagnóstico
oculto ainda exigem projeções próprias nas B11–B13. [Contrato B08](B08_CASOS_COMPARACAO.md).

## Atividades por turma — B09

`Activity` fixa turma e versão publicada de exercício do mesmo professor, com
FKs restritivas e ciclo DRAFT → OPEN → CLOSED. Abertura/encerramento manuais têm
datas do servidor e bloqueio por linha; repetição preserva as datas. CLOSED não
reabre. O PostgreSQL valida combinações de estado/datas. Não há agendamento,
edição/exclusão ou envio avaliativo nesta etapa.

As listas e os detalhes aplicam responsabilidade docente ou matrícula ativa no
banco. Aluno não vê DRAFT, nem em totais; OPEN/CLOSED são consultáveis enquanto
a matrícula for válida. Detalhes de ambos os papéis usam somente o read model
público B08. `question-selects.ts` compartilha essa seleção entre prévia e
atividade; não se carrega bateria privada para o cliente filtrá-la.

Envios futuros devem revalidar matrícula e OPEN no momento da aceitação,
serializando com encerramento; esta entrega não conclui tentativas B11/B12.
F05 incorpora as atividades no React, com criação/ciclo de vida docente e leitura discente. [Contrato B09](B09_ATIVIDADES.md).


## Transporte para avaliação — B10

`Judge0Module` exporta `Judge0Port` para os consumidores por DI. Metadados usam
`/version` textual e `/languages`; submissões unitárias e lotes usam Base64/UTF-8,
limites seguros da versão e sandbox com rede desabilitada. E01 mantém seus padrões.
Lotes limitados a 20 têm aceitação parcial por ID interno/posição na criação e
consulta associada por token. Token/resultado ausente, duplicado ou inválido não
contamina outros casos; timeout de POST mantém aceitação incerta. GET sem
confirmação mantém o item indisponível para nova consulta, sem reenviar código.

Nenhuma rota pública ou persistência educacional foi acrescentada nesta fatia.
Tipos de resultado são internos: stdout/stderr/compilação de casos ocultos não
podem ser expostos ao aluno. B11 deve persistir tentativa/rodada/casos; B12 deve
enviar fora da transação e guardar tokens antes de responder, com as limitações
de atomicidade SQL/HTTP do MVP. B13 consolida somente resultados confiáveis.
[Contrato e evidências B10](B10_ADAPTER_JUDGE0.md).

## Tentativas e rodadas — B11

`AttemptsModule` registra código imutável do aluno com atividade, versão e
matrícula. POST idempotente por aluno/atividade/requestId cria tentativa,
rodada 1 e reservas de todos os casos em transação. Locks Classroom → Activity
serializam com revogação e encerramento; revalidação acontece após o lock.
FKs compostas impedem associações entre versões/turmas/alunos incompatíveis.
Triggers protegem código, identidade das rodadas/casos, token e resultados
terminais. A rodada de maior número é a vigente; as anteriores permanecem.

Consulta por ID exige aluno proprietário com matrícula ativa ou professor da
turma e projeta apenas código/metadados. Nenhuma relação de casos ou JSON de
resultado é selecionada para HTTP. Registro e leitura não chamam Judge0; B12
implementará despacho/consulta fora da transação, e B13 consolidação, listas e
feedback. [Contrato e evidências B11](B11_TENTATIVAS_RODADAS.md).

## Despacho e consulta educacionais — B12

O registro B11 permanece separado do despacho explícito. `AttemptExecutionService`
coordena `AttemptExecutionStore` e a porta B10. A reserva SQL bloqueia turma e
rodada, revalida vínculo e fixa metadados antes de um único POST batch fora da
transação. Confirmações são gravadas por caso, sem rollback dos demais tokens
quando um deles falha. Aceitação incerta não libera novo POST da mesma rodada.

`EvaluationRunTransport` separa coordenação mutável da identidade imutável B11.
Consulta GET própria usa reserva/frequência persistidas por rodada, busca apenas
tokens conhecidos e aplica atualizações condicionais. Tokens/resultados privados
ficam no servidor; projeção retorna somente resumo operacional. Não há fila,
worker ou tarefa solta após resposta; desde a R2, o reconciliador periódico
reaproveita a mesma consulta. Registro/execução técnica não equivalem a nota;
a consolidação e o feedback são da B13.
[Contrato, recuperação e evidências B12](B12_ENVIO_CONSULTA.md).

## Consolidação e acompanhamento — B13

`AttemptResultsService` lê snapshots RepeatableRead; o domínio puro consolida o
manifesto da versão e vereditos conhecidos sem diminuir denominadores. Percentual
final só existe para baterias completas sem falhas operacionais. Não se mantém
cache/tabela redundante de nota; a leitura é idempotente, sem worker ou HTTP.

Resumos SQL extraem somente ID de veredito do JSON privado. Feedback seleciona
PUBLIC no banco para o aluno; valores ocultos exigem professor responsável e
autoria. Mappers enumeram campos e nunca retornam token/serializer bruto.
Históricos próprios/docentes paginam sob escopo; progresso usa matrículas
atualmente ativas e a última tentativa elegível/maior rodada, com janela e
indicadores T05 explícitos. Não há ranking, melhor tentativa implícita ou
reconstrução de estados históricos arbitrários.

B11 grava o instante de aceitação após a validação sob bloqueio, preservando a
janela mesmo se a transação tiver começado antes de esperar. Não há migração
nova. [Contrato e evidências B13](B13_CONSOLIDACAO_CONSULTAS.md).

## Contrato público e integração — B14

`ContractsModule` serve o OpenAPI 3.1 mantido em `openapi.ts`, independente de
Prisma. Os artefatos `@codelab/api-contract` (JSON + tipos gerados) são
verificados contra a fonte e por um consumidor isolado; nenhum checkout importa
fontes do outro. Um teste de inventário garante que toda rota real está
documentada uma vez. O corpo JSON aceita até 1 MB, igual ao proxy web.

O fluxo `scripts/test-backend-real` exercita todas as operações públicas (42 desde a U01) por HTTP com banco
descartável e o Judge0 real atrás de um proxy HTTP descartável, validando cada
resposta contra o schema estrito, inclusive após reinício da API. A revisão de
15/12 deixou ajustes de limites, cotas, logs e concorrência antes da B15.
[Contrato e evidências B14](B14_CONTRATO_INTEGRACAO.md).

## Prontidão para sala — R1

`RateLimitService` (janelas fixas no PostgreSQL) é compartilhado por sessão,
login, cadastro e prática, identificando o cliente pelo endereço que o último
proxy confiável anexou (`TRUST_PROXY_HOPS`; 1 no compose, por causa do nginx do
web). Bootstrap conta só sessões novas.

A cota de tentativas, decidida pelo usuário, é uma rodada em andamento e 30 s
entre envios, por aluno e atividade. Ela roda dentro das transações de registro
(B11) e despacho (B12), sob o lock do aluno (desde a R2, a matrícula), e vem
injetada por `ATTEMPT_QUOTA`. Uma rodada abandonada deixa de bloquear após 120 s.

A prática E01 passou a exigir conta: `CodeExecution.userId` (execuções anônimas
antigas ficam inacessíveis), uma execução em andamento por conta, serializada
pela linha do usuário (`FOR NO KEY UPDATE`), janela por conta e consulta ao
executor no máximo a cada 500 ms.

Toda 429 traz `retryAfterSeconds` e `Retry-After` (contrato 0.2.0).
`ApiExceptionFilter` registra 5xx/429 como JSON com rota, status, classe e
código do erro, sem mensagens, e devolve 500 opaco para erros inesperados.
[Entrega e evidências R1](R1_PRONTIDAO_SALA.md).

## Progresso e concorrência — R2

Registro e despacho travam `Classroom` e `Activity` com `FOR SHARE` e a
`Enrollment` do aluno com `FOR NO KEY UPDATE` (`lockEnrollment`): colegas não
esperam uns pelos outros e cada aluno segue serializado. Matrículas (B06) e
encerramento (B09) mantêm `FOR UPDATE`, na mesma ordem.

`NOT_DISPATCHED` marca rodada registrada e nunca enviada. O progresso docente usa
a última tentativa despachada; o aluno só com tentativa não despachada fica em
`counts.notDispatched`, fora da participação (contrato 0.3.0).

`EvaluationReconciler` roda a cada `EVALUATION_RECONCILER_MS` (padrão 5 s; 0
desliga): expira despachos parados e atualiza até 20 rodadas pendentes por
passada com `refreshRun`, sob a reserva `EvaluationRunTransport` da consulta do
aluno. Nunca despacha nem repete POST.
[Entrega e evidências R2](R2_PROGRESSO_CONCORRENCIA.md).

## Exercícios padrão

Pedido do usuário: exercícios introdutórios sempre disponíveis. Como autoria,
privacidade dos ocultos e atividades dependem do professor autor, cada professor
recebe cópias próprias publicadas, em vez de um acervo compartilhado sem dono.
`StarterQuestionsService` valida o catálogo com o mesmo pipe das rotas e, por
professor, numa única transação que bloqueia a linha do usuário
(`FOR NO KEY UPDATE`), cria e publica a versão 1 pelas mesmas regras de
`QuestionsService` (`createPublishedIn`). `Question.starterKey`, única por autor
e nunca projetada, reconhece a cópia mesmo após renomeação ou nova versão;
título igual já existente é adotado. Não há rota HTTP: o CLI
`provision-starter-questions` roda no fim de `./scripts/api up` e de
`create-teacher`.

## Operação — B15

Uma só entrada de CI (`./scripts/ci`, chamada pelo workflow) roda em Docker:
rápidos com lint/formato, contratos, integração e recuperação. A configuração
tem três camadas: variáveis da API (`.env.example`), ajustes do Compose
(`infra/nest-api.env.example`) e seleção da stack pelo shell. Os exemplos são
conferidos contra o código por teste.

Backup e restauração usam `pg_dump`/`pg_restore` dentro do contêiner do banco.
A restauração para a API, grava um backup de segurança, restaura num banco
provisório e só então troca o banco e aplica as migrações. O dump não depende
das credenciais (`--no-owner`). `scripts/test-recovery` demonstra reconstrução,
perda total e restauração numa cópia isolada. Depois da validação da T21, o
Rails foi apagado a pedido do usuário ([registro](RETIRADA_RAILS_MVP.md)).
[Entrega e runbook B15](B15_OPERACAO.md).
