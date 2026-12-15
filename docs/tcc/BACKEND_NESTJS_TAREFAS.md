# Backend NestJS — tarefas e critérios de aceite

Data: 7 de novembro de 2026. Orientação do usuário: começar pelo backend e executar **uma tarefa por vez**. A arquitetura permanece Judge0 + NestJS/TypeScript + React/TypeScript em repositórios separados.

**Este arquivo é o único registro do estado do backend** (checklist abaixo e "Próxima tarefa"). README, arquitetura e `AGENTS.md` apontam para cá e não repetem status.

O React fica para sua etapa própria. O backend está em `codelab-api`, com Git/lockfile/Docker/CI próprios; o executor permanece em `judge0`. A separação foi solicitada após a B01. Isso não declara concluída toda a transição de produto. Os serviços Rails existentes permanecem recuperáveis durante a substituição.

**Prioridade atual do usuário: MVP simples, sem fila/worker próprios.** B03 foi adiada e não bloqueia B04–B15; a B12 foi simplificada para envio/consulta HTTP diretos. Os IDs foram preservados para manter o histórico. As filas internas do Judge0 continuam fazendo parte do executor.

**Antecipação solicitada pelo usuário:** E01 criou a rota de execução antes da autenticação, como prática local; desde a R1 ela exige conta, por decisão do usuário. Essa fatia usa partes de B10–B12, sem concluir as tentativas educacionais.

## Ordem de execução

| ID | Tarefa | Critério de conclusão | Relação com o plano geral |
| --- | --- | --- | --- |
| B01 | Base executável NestJS | Repositório válido, configuração validada, `/api/health`, encerramento do processo, build/typecheck/testes e execução Docker documentados | Primeira fatia da R02/T06 |
| B02 | PostgreSQL e Prisma | Banco/usuário próprios, primeira migração, isolamento dos testes e readiness real do banco; sem acessar tabelas Judge0 | R02/T03/T04 |
| B03 | Redis/BullMQ e worker — **adiada** | Evolução posterior, a retomar quando houver necessidade; não é dependência do MVP | Fora do caminho atual |
| B04 | Usuários e credenciais | Modelo de usuário, hash de senha, unicidade e procedimento administrativo de professor; cadastro não concede privilégios | T07 |
| E01 | Execução de prática antes da autenticação — **concluída** | POST/GET no NestJS, Python 3, persistência, tokens privados, limites e execução real; sem turmas/casos ocultos. Exige conta desde a R1 | Primeira fatia de B10–B12 |
| B05 | Sessões e autorização | Login/logout/expiração, cookie HttpOnly, CSRF, limitação de login e guards/políticas por recurso testados | T07 |
| B06 | Turmas e matrículas | Responsável docente, matrícula única, listas/detalhes/alterações restritos ao vínculo e testes de acesso cruzado | T08 |
| B07 | Exercícios e versões | Rascunho/publicação imutável, enunciado, linguagem, limites e código inicial, com autorização docente | T09 |
| B08 | Casos públicos/ocultos | Bateria válida e versionada, política textual definida, projeções por perfil sem vazamento de entradas/gabaritos/saídas ocultas | T10 |
| B09 | Atividades | Vincular turma/versão, abrir/encerrar e validar matrícula/disponibilidade | T11 |
| B10 | Adapter HTTP Judge0 | Descoberta de linguagem, Base64/UTF-8, envio direto sem esperar execução, batch parcial, consulta e timeouts; mocks e execução real distintos | T12 |
| B11 | Tentativas e rodadas | Código/versões imutáveis, resultados únicos por rodada/caso, tokens privados e histórico rastreável | T13 |
| B12 | Envio e consulta diretos | Persistir tentativa/casos antes do HTTP, guardar tokens no servidor, consultar resultados quando solicitado, limitar polling e impedir reenvio cego/duplicação; sem outbox ou worker próprios | T14 simplificada |
| B13 | Consolidação e APIs de consulta | Percentual conforme T05, histórico próprio, consultas docentes paginadas/autorizadas e nenhuma penalização por falha operacional | T15/T16/T17 |
| B14 | Contrato público e integração de backend | OpenAPI/contratos consumíveis pelo React, fluxo completo via HTTP com contas sintéticas, acesso cruzado/ocultos/retomada testados | Base para T19/T20/T21 |
| B15 | Consolidação de CI e operação | CI dos contratos implementados, documentação, configuração e recuperação reproduzíveis; retirar Rails do fluxo somente após validar substituição | R04/T04/T22, escopo backend |

B14 não exige o frontend pronto nem conclui sozinha a validação de experiência T21. A CI começa com os testes disponíveis e cresce a cada tarefa; B15 revisa o conjunto. Sessão e política de dados seguem a arquitetura vigente, sem JWT em localStorage por padrão.

## Situação

- [x] **B01 — concluída.** NestJS executável em Docker, configuração validada, `/api/health`, encerramento/reinício e build/typecheck verificados. **18 testes Jest/Supertest passaram**, também em container sem rede externa. [Entrega e evidências](B01_BASE_NESTJS.md). O endpoint indica somente que a API está respondendo.
- [x] **B02 — concluída no repositório independente.** PostgreSQL próprio, papel sem superuser, Prisma e migração inicial, readiness real e testes descartáveis. **32 testes rápidos + 6 de integração aprovados**. [Entrega e evidências](B02_POSTGRESQL_PRISMA.md).
- **B03 — adiada por decisão do usuário.** Foram removidas as dependências BullMQ/ioredis iniciadas antes dessa decisão; não houve implementação de fila, serviço Redis ou worker no backend.
- [x] **B04 — concluída.** Cadastro de aluno, e-mail único/normalizado, hash scrypt e criação administrativa de professor. **58 testes rápidos + 14 de integração aprovados**; migração aplicada à API local. [Entrega e verificação manual](B04_USUARIOS_CREDENCIAIS.md).
- [x] **E01 — concluída.** `POST /api/executions` e `GET /api/executions/:id`, execução de prática sem autenticação conforme solicitado. **105 testes rápidos, 27 de integração com executor simulado e 6 execuções reais via NestJS/Judge0 aprovados**. [Entrega e exemplos](E01_EXECUCAO_HTTP.md).
- [x] **B05 — concluída.** Sessões revogáveis em PostgreSQL, login/logout/expiração, cookie HttpOnly, CSRF, limitação persistida e autorização docente por autoria em Q01. **155 testes rápidos + 64 de integração aprovados**. [Entrega e uso](B05_SESSOES_AUTORIZACAO.md).
- [x] **B06 — concluída.** Turmas com responsável docente, matrícula manual por e-mail, vínculo único com revogação/reativação e escopo em detalhes/listas/totais. **195 testes rápidos + 88 de integração aprovados**. [Entrega e uso](B06_TURMAS_MATRICULAS.md).
- [x] **B07 — concluída.** Q01 evoluída com snapshots numerados, abertura explícita de rascunho, histórico autorizado, limites seguros e preservação das publicações anteriores. **232 testes rápidos + 107 de integração aprovados**. [Entrega e uso](B07_EXERCICIOS_VERSOES.md).
- [x] **B08 — concluída na API.** Casos PUBLIC/HIDDEN e política textual em snapshots; prévia sem dados ocultos, autorização por autoria, proteção de clientes legados e migração preservando o histórico. **279 testes rápidos + 121 de integração aprovados**. [Entrega e limites](B08_CASOS_COMPARACAO.md). F04 já integra os controles React de B08.
- [x] **B09 — concluída na API.** Atividades por turma/versão publicada, DRAFT/OPEN/CLOSED manual, matrícula ativa e conteúdo público autorizado, sem tentativas/envios. **315 testes rápidos + 140 de integração aprovados**. [Contrato e evidências](B09_ATIVIDADES.md). F05 integra as atividades no React, registrada no commit frontend `59c063d`.
- [x] **B10 — concluída.** Adapter HTTP com versão textual, descoberta Python 3, limites por versão, aceitação parcial, consulta por token, prazos e falhas sem retry de POST. **389 testes rápidos + 140 integrações de regressão + 6 execuções reais na verificação final aprovados**. [Contrato e evidências](B10_ADAPTER_JUDGE0.md). Não cria tentativas ou novas rotas públicas.
- [x] **B11 — concluída.** Registro idempotente de código/atividade/versão/matrícula, rodada inicial e todos os casos em transação; FKs compostas, imutabilidade e consulta por ID autorizada sem dados ocultos/tokens. **419 testes rápidos + 160 integrações aprovados**. [Contrato e evidências](B11_TENTATIVAS_RODADAS.md). Sem despacho ou consolidação.
- [x] **B12 — concluída.** Despacho explícito por rodada com reserva durável antes do HTTP, tokens parciais independentes, consultas limitadas/persistidas e incerteza sem reenvio. Resumo operacional autorizado sem dados ocultos/percentual. **445 testes rápidos + 189 integrações aprovados**, com Judge0 HTTP simulado nesta fatia. [Contrato e evidências](B12_ENVIO_CONSULTA.md).
- [x] **B13 — concluída.** Consolidação T05 por manifesto, percentual final nullable, projeções público/autor, histórico próprio/docente paginado e progresso por última tentativa elegível/rodada, com N/S/C/P/F/A explícitos. **513 testes rápidos + 212 integrações aprovados**; sem migração nova. [Contrato e evidências](B13_CONSOLIDACAO_CONSULTAS.md).
- [x] **B14 — concluída.** OpenAPI 3.1 com inventário de rotas e schemas estritos, artefatos `@codelab/api-contract` verificados, limite JSON de 1 MB e fluxo HTTP completo com contas sintéticas, banco descartável e **Judge0 real** (41/41 operações, reinício, privacidade dos ocultos). **521 testes rápidos + 212 integrações + fluxo real aprovados**; sem migração nova. [Contrato e evidências](B14_CONTRATO_INTEGRACAO.md).
- [x] **R1 — concluída.** Limites pelo endereço real atrás do proxy (`TRUST_PROXY_HOPS`), cota de tentativas (uma rodada em andamento e 30 s entre envios), prática com conta e cota própria, 429 com `retryAfterSeconds`/`Retry-After` (contrato 0.2.0) e filtro global com logs sem dados sensíveis. **535 testes rápidos + 224 integrações + fluxo real 41/41**. [Entrega e evidências](R1_PRONTIDAO_SALA.md).
- [x] **Exercícios padrão — concluídos (pedido do usuário, fora da sequência).** Seis exercícios introdutórios publicados para todo professor, idempotente por `Question.starterKey`, entregues por `./scripts/api up`/`create-teacher`/`starter-questions`. **578 testes rápidos + 231 integrações**; migração `20261215000200_starter_questions`. [Detalhes](../../README.md#exercícios-padrão).
- [x] **R2 — concluída.** Categoria `NOT_DISPATCHED` e progresso pela última tentativa despachada (contrato 0.3.0), turma/atividade em `FOR SHARE` com lock por aluno, conflito de unicidade como replay e reconciliador em processo (`EVALUATION_RECONCILER_MS`). Carga com 40 e 80 alunos sem 5xx. **596 testes rápidos + 236 integrações + fluxo real 41/41**; sem migração nova. [Entrega e evidências](R2_PROGRESSO_CONCORRENCIA.md).
- [x] **R3 — concluída.** ESLint (correção) e Prettier (configuração do web) com todo o código formatado e checados em `./scripts/api test`/CI; `compareTextOutput` removida; máquina de estados de `CaseResult` em `case-state.ts`, conferida contra o trigger; status do backend só neste arquivo. **579 testes rápidos + 236 integrações + fluxo real 41/41**; sem migração nem mudança de contrato. [Entrega e evidências](R3_MANUTENCAO.md).
- [x] **U01 — troca de senha — concluída (pedido do usuário, fora da sequência).** `POST /api/auth/password` com senha atual, nova senha nas regras do cadastro, limite de 5 tentativas por conta e compare-and-set na transação; encerra todas as sessões da conta e devolve uma nova (contrato 0.4.0). Senha atual errada é 403 com código próprio, nunca 401. **593 testes rápidos + 241 integrações + fluxo real B14 (42/42 operações)**; sem migração. Integrada no React pela F09. [Entrega e evidências](U01_TROCA_SENHA.md).
- [x] **B15 — concluída (escopo backend).** `./scripts/ci` única para uso local e workflow (rápidos com lint/formato, contratos, integração e recuperação), aprovada a partir de cópia limpa; configuração em três camadas com exemplos conferidos por teste; `backup`/`restore` com backup de segurança, banco provisório e migrações; `scripts/test-recovery` demonstra reconstrução, perda total e restauração com dados idênticos; runbook de operação. Revisão da R3 corrigiu CI duplicada, `.env.example` atrasado e `fetch` no ESLint. Rails preservado e fora do caminho normal; **retirada formal aguarda a T21**. **582 testes rápidos + 236 integrações + recuperação**; sem migração nem mudança de contrato. [Entrega e evidências](B15_OPERACAO.md).

B10 completa o transporte; B11 registra tentativas; B12 despacha/consulta; B13
consolida e apresenta resultados/histórico/indicadores autorizados. A prática
(com conta desde a R1) continua independente. As telas React de envio/avaliação são etapa própria.

## Ajustes da revisão de 15 de dezembro de 2026

A revisão arquitetural de B01–B14 levantou pontos a resolver antes da B15, uma
fatia por vez:

- **R1 — prontidão para sala — concluída.** Limite de login/bootstrap pelo IP
  real atrás do proxy (`TRUST_PROXY_HOPS`), limites em `POST /users` e
  `POST /executions`, cota de tentativas/rodadas por aluno e filtro de exceção
  global com logs estruturados sem código, gabaritos ou tokens. Decisões do
  usuário: uma rodada em andamento e 30 s entre envios; prática exige login.
  [Entrega](R1_PRONTIDAO_SALA.md).
- **R2 — progresso e concorrência — concluída.** Categoria `NOT_DISPATCHED`, e o
  progresso docente usa a última tentativa despachada; turma/atividade em
  `FOR SHARE` com lock por aluno na matrícula; conflito de unicidade vira replay;
  reconciliador leve em processo (`EVALUATION_RECONCILER_MS`) conclui avaliações
  de quem fechou a aba; teste de carga com 40 e 80 alunos. Decisão do usuário:
  reconciliador em processo, não disparado pelo professor.
  [Entrega](R2_PROGRESSO_CONCORRENCIA.md).
- **R3 — manutenção — concluída.** ESLint/Prettier na API, remoção de
  `compareTextOutput` (código morto com regex quadrática), máquina de estados de
  `CaseResult` centralizada e status do projeto num único lugar.
  [Entrega](R3_MANUTENCAO.md).

Com R1–R3 concluídas, a B15 fechou a lista (revisão da R3 incluída).

**Próxima tarefa do backend: nenhuma na lista B** (B03 continua adiada). O
usuário decide a próxima etapa. A F06 e a F07 entregaram no `codelab-web` o
envio e a avaliação do aluno e o acompanhamento do professor, e a **T21 foi
validada pela interface** com dados sintéticos (ver [Validação T21](#validação-t21)).
Depois dela, a F08 acrescentou o cadastro de aluno pela interface (ver
[Interface F08](#interface-f08)), e a U01/F09, a troca de senha (ver
[Interface F09](#interface-f09)). O Rails `codelab/` foi apagado a pedido do
usuário, sem backup novo ([registro](RETIRADA_RAILS_MVP.md)). Aguardam decisão do
usuário:
- o prazo de retenção da prática (`CodeExecution`);
- a retirada do protótipo `/mvp` do `judge0`: [plano proposto](RETIRADA_RAILS_MVP.md#proposta-pendente--protótipo-mvp), aguardando aprovação;
- as duas observações de uso registradas na T21.

A T21 não é evidência de usabilidade ou aprendizagem: o estudo com pessoas é a T23.

## Fluxo mínimo de avaliação planejado

1. O cliente registra código via POST B11 com requestId. O servidor autentica, verifica vínculo/atividade e registra tentativa/rodada/casos no PostgreSQL. A F06 integra esse fluxo no React.
2. O cliente solicita POST `/api/attempts/:id/dispatch`. NestJS reserva o despacho, envia o lote ao Judge0 por HTTP fora da transação e guarda tokens internamente antes de responder, sem aguardar a conclusão das execuções.
3. O cliente consulta GET `/api/attempts/:id/evaluation`; NestJS limita a frequência no PostgreSQL, consulta tokens conhecidos, persiste e devolve resumo operacional autorizado. GET `/api/attempts/:id/results` apresenta consolidação e feedback B13, sem novo HTTP ao motor.
4. Fechar a página interrompe o polling, mas o Judge0 continua as execuções já aceitas. Desde a R2, o reconciliador em processo (`EVALUATION_RECONCILER_MS`) consulta as rodadas pendentes com a mesma reserva da consulta do aluno e grava os resultados; ele nunca despacha nem repete POST.
5. Se a API cair durante o envio e a aceitação ficar incerta, registrar essa condição e permitir ação explícita do usuário; não repetir POST automaticamente. Tokens já salvos permitem consultas após reinício. Falha operacional não vira resposta errada.

B11–B13 entregam registro, transporte, consolidação e consultas no backend; B14 validou o fluxo integrado por HTTP com o motor real; a F06 integra o envio e o resultado do aluno no React, e a F07, o acompanhamento do professor. Filas, outbox e recuperação automática de envios ficam para evolução posterior.

## Base da B01

- Código NestJS em `src/`, pacote `codelab-api`, com Git e lockfile próprios. A B01 original usava workspace; os testes foram executados novamente após a extração.
- NestJS modular por funcionalidade, controller HTTP pequeno e configuração centralizada validada.
- TypeScript estrito e testes Jest/Supertest. O uso de banco descartável começa na B02.
- API em porta local 3001 durante a convivência com o Rails. Compose isolado da API, sem parar serviços ou remover volumes existentes.
- Sem executar código de alunos no Node; a integração de avaliação continua pertencendo ao Judge0, mediada pelo Nest nas tarefas correspondentes.

## Interface antecipada — F01

O usuário priorizou o MVP e solicitou a interface React depois da E01. F01 foi entregue no repositório independente `../codelab-web`, consumindo somente `/api` do NestJS: editor Python, entrada/esperado, resultado, rascunhos e retomada. Há 21 testes de UI com API simulada e um fluxo de navegador com duas execuções reais. F01 não implementa tela de login ou turmas; os backends B05/B06 e B08–B15 foram entregues depois. [Relatório local da interface](../../../codelab-web/docs/F01_INTERFACE_REACT.md).


## Interface F02 antecipada

Login/logout, turmas e matrículas B05/B06 foram integrados ao React antes da B07,
a pedido do usuário. F02 tem 39 testes simulados e um fluxo real com NestJS e
PostgreSQL descartável. [Guia local](../../../codelab-web/docs/F02_TURMAS_MATRICULAS.md).
Não inclui formulário de exercícios ou cadastro visual de alunos.

## Interface F04

F04 integra visibilidade PUBLIC/HIDDEN, indicação da comparação textual e prévia
de versão pela projeção B08. Há 69 testes de navegador simulados e dois fluxos
reais com NestJS/PostgreSQL descartável. [Guia local](../../../codelab-web/docs/F04_CASOS_PREVIA.md).
B09 foi entregue depois na API; F05 integra atividades no React. Tentativas continuam pendentes.


## Interface F05

F05 integra atividades B09 por turma, seleção de versão publicada, criação em
rascunho, abertura/encerramento e leitura discente com projeção pública. São
85 testes simulados e um fluxo real com API/PostgreSQL descartáveis; commit
frontend `59c063d`. [Guia local](../../../codelab-web/docs/F05_ATIVIDADES.md).
Ainda não inclui envio de soluções, tentativas ou avaliação.

## Interface F06

F06 integra as rotas B11–B13 à página da atividade:
- envio do aluno com `requestId`, sem POST automático repetido;
- envio para avaliação e polling com prazo;
- resultado consolidado só com casos públicos;
- histórico próprio.

São 100 testes simulados e um fluxo real com API/PostgreSQL descartáveis e o
Judge0 ativo (seis execuções sintéticas). [Guia local](../../../codelab-web/docs/F06_ENVIO_AVALIACAO.md).
Ainda não incluía a tela de acompanhamento do professor (F07).

## Interface F07

F07 integra as consultas docentes B13/R2 à página da atividade:
- indicadores e distribuição por situação;
- um aluno por linha, com filtro e paginação que não mudam os denominadores;
- histórico de envios de cada aluno;
- resultado com código e, só para o autor do exercício, os casos ocultos.

Só consulta (GET), sem polling nem POST. São 109 testes simulados, e o fluxo
real da F06 agora termina com o professor acompanhando pela interface.
[Guia local](../../../codelab-web/docs/F07_ACOMPANHAMENTO.md). Com ela, todas as
telas do caminho da T21 passaram a existir.

## Validação T21

Em 15/12/2026, `npm run test:t21:real` (no `codelab-web`) repetiu pela interface
o cenário do §7 de `MVP_E_ARQUITETURA.md`. Usou a bateria da T05 (2 casos
públicos e 8 ocultos), com API/PostgreSQL descartáveis e o Judge0 real por HTTP,
sem interceptar rotas. Passou em duas execuções seguidas (71 s cada; 4 tentativas
e 40 execuções sintéticas por execução).

Foram verificados:
- publicação, turma e atividade pela interface;
- envio simultâneo: A 10/10 (100%) e B "candidato zero" 7/10 (70%);
- ocultos ausentes da página, do armazenamento e do JSON do aluno;
- acompanhamento com 2 de 2 participantes e 50% de aprovação entre avaliados;
- acesso cruzado: colega, aluno sem matrícula e professora de outra turma
  bloqueados na interface, e sete sondagens HTTP com 403/404;
- motor inacessível no envio: código preservado, sem percentual, sem contar como
  erro, e retomada da mesma tentativa;
- motor inacessível durante a avaliação: em andamento, fora da aprovação, e
  concluída depois;
- reinício da API com sessões e resultados preservados;
- encerramento com histórico mantido e `POST` recusado com 409.

A falha operacional definitiva, a confirmação perdida, a carga de 40/80 alunos,
o reconciliador e o backup ficaram com evidência simulada ou só da API.
[Registro](../../../codelab-web/docs/T21_VALIDACAO.md).

## Interface F08

F08 integra ao React o cadastro de aluno da B04 (`POST /api/users`), sem mudar
a API:
- rota pública `#/cadastro`, aberta a partir do login;
- validação local com as mesmas regras da API e mensagens por campo;
- login automático depois do cadastro;
- confirmação perdida conferida pelo login, sem reenvio automático.

Contas de professor continuam só pela CLI. São 115 testes simulados, e o teste
real de turmas agora cria a aluna pela interface, incluindo o 409 de e-mail
repetido. [Guia local](../../../codelab-web/docs/F08_CADASTRO_ALUNO.md).

## Interface F09

F09 integra a U01 ao React na página **Minha conta** (`#/conta`), aberta pelo
nome no cabeçalho:
- dados da conta;
- troca de senha com validação local;
- adoção do CSRF novo depois da troca;
- senha atual errada marcada no próprio campo;
- confirmação perdida conferida por `GET /api/auth/me`, sem reenvio.

São 121 testes simulados, e o teste real de turmas agora troca a senha da aluna
pela interface e confere que outro navegador da conta volta ao login.
[Guia local](../../../codelab-web/docs/F09_TROCA_SENHA.md).
