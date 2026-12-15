# R2 — progresso e concorrência

Entrega de 15 de dezembro de 2026, segundo ajuste da revisão arquitetural de
B01–B14. Corrige o progresso docente quando o aluno registra e não despacha,
tira a fila entre colegas no registro e no despacho, e conclui avaliações de
quem fechou a aba, sem fila nem worker. Mede o resultado com uma turma
simulada.

## Decisão do usuário

- **Atualização sem o navegador do aluno:** reconciliador leve dentro do
  processo da API, desligável por configuração. Não depende de ação do
  professor e não usa fila, Redis ou worker separado.

## Tentativa nunca despachada

Antes, o progresso docente mostrava a tentativa mais recente do aluno. Se ele
registrava código novo e fechava a aba antes do despacho, essa tentativa
(`PREPARED`, contada como `PROCESSING`) escondia a anterior, já avaliada, e
nunca saía de "pendente".

- Nova categoria **`NOT_DISPATCHED`**: rodada registrada e nunca enviada ao
  executor. O despacho tira todos os casos de `PREPARED` numa só transação, então
  uma rodada está inteira nesse estado ou fora dele. Na prioridade fica logo
  abaixo de `OPERATIONAL`. O resumo é `PENDING`, sem percentual.
- **Progresso docente:** representa o aluno pela tentativa mais recente que
  chegou ao executor. A não despachada só aparece quando o aluno não tem outra;
  aí a categoria dele é `NOT_DISPATCHED`.
- **Indicadores:** `counts.notDispatched` e `byCategory.NOT_DISPATCHED`. Esse
  aluno fica fora de `submitted` (participação) e da cobertura, porque nenhum
  código dele foi avaliado. O denominador `eligible` continua com todos.
- **Aluno:** o histórico próprio continua listando a tentativa, com a mensagem
  "A tentativa foi registrada, mas ainda não foi enviada para avaliação."
- **Contrato 0.3.0:** categoria e contador novos no OpenAPI e no pacote
  `@codelab/api-contract`. O web ainda não usa categorias de avaliação, então
  não precisou mudar.

## Bloqueios

Antes, registro (B11) e despacho (B12) travavam a linha de `Classroom` com
`FOR UPDATE`: toda a turma esperava numa fila única. Agora:

1. `Classroom` **`FOR SHARE`**: colegas não esperam uns pelos outros. Mudanças
   de matrícula (B06) continuam com `FOR UPDATE` na turma, então revogação e
   registro seguem mutuamente exclusivos.
2. `Enrollment` do próprio aluno **`FOR NO KEY UPDATE`** (`lockEnrollment`): as
   requisições de um mesmo aluno continuam uma por vez. É esse lock que protege
   a cota da R1 e os replays por `requestId`. Ele é lido depois do lock da
   turma, então uma revogação já confirmada é vista.
3. `Activity` **`FOR SHARE`** no registro. O encerramento (B09) usa
   `FOR UPDATE` na atividade sem esperar a turma.

Todos seguem a mesma ordem (turma → matrícula → atividade). A B06 trava a turma
antes da matrícula, e a B09 só trava a atividade, então não há ciclo de espera.

- **Conflito de unicidade (P2002) no registro:** antes virava 503. Agora o
  registro roda de novo uma vez e devolve o replay (ou 409 com código diferente).
  Com o lock por aluno, esse conflito não deveria acontecer; o tratamento é
  defensivo. Um segundo conflito seguido continua sendo o 503 sanitizado.
- **Criação do transporte da rodada:** `createMany` com `skipDuplicates`
  (`ON CONFLICT DO NOTHING`), para que a consulta do aluno e a do reconciliador
  na mesma rodada nunca colidam.

## Reconciliador

`EvaluationReconciler` roda a cada `EVALUATION_RECONCILER_MS` (padrão
**5000**; 0 desliga; aceita 1000–60000; padrão 0 em testes). O compose lê
`CODELAB_EVALUATION_RECONCILER_MS`. Só o servidor HTTP o inicia (`main.ts`,
depois do `listen`); os CLIs que compartilham o `AppModule` não. Em cada passada:

1. Marca `DISPATCH_UNCERTAIN` os casos em `DISPATCHING` há mais de 30 s, a mesma
   regra que a consulta do aluno já aplicava a uma rodada.
2. Busca até **20** rodadas com casos `QUEUED`/`RUNNING` com token e janela de
   consulta livre, as que esperam há mais tempo primeiro.
3. Atualiza uma de cada vez com `refreshRun`, o mesmo código da consulta do
   aluno (`GET /api/attempts/:id/evaluation`), sob a mesma reserva durável
   (`EvaluationRunTransport`). Nunca há dois GETs da mesma rodada ao mesmo tempo,
   entre abas ou processos, e o intervalo de 1 s por rodada continua valendo.
4. Lote cheio: a próxima passada vem depois de 1 s, em vez do período normal.

O reconciliador **nunca despacha** (a tentativa `NOT_DISPATCHED` espera o
aluno) e **nunca repete POST**. Usa uma conexão por vez. Uma passada nunca lança
erro: falhas geram uma linha `reconciler_failed` com classe e código, sem
mensagens. No desligamento, ele para antes de o banco desconectar e espera a
passada em andamento.

## Teste de carga

`./scripts/api test-load` (opcional, cerca de 1 min) sobe o PostgreSQL
descartável e roda `test/load/classroom-burst.spec.ts`: HTTP real, pool real
(5 conexões, timeouts de 2 s), executor simulado por HTTP (40 ms por chamada,
1,5 s até o veredito) e reconciliador a cada 1 s. Cada aluno registra e
despacha com clique duplo e consulta até o fim. **Um em cada quatro fecha a aba
logo depois de despachar** e só o reconciliador pode concluir essas avaliações.
`CODELAB_LOAD_STUDENTS` muda o tamanho da turma.

| Alunos | Código | Registro p95 / máx. | Despacho p50 / p95 / máx. | 5xx | Avaliados |
| --- | --- | --- | --- | --- | --- |
| 40 | antes da R2 | — | — / 1,18 s / 1,23 s | 0 | 40/40 |
| 40 | R2 | 0,49 s / 0,51 s | 0,88 s / 1,06 s / 1,13 s | 0 | 40/40 (10 pelo reconciliador) |
| 80 | antes da R2 | 1,22 s / 1,27 s | 1,91 s / 2,42 s / 2,53 s | 0 | 80/80 |
| 80 | R2 | 0,84 s / 0,88 s | 1,42 s / 1,80 s / 1,87 s | 0 | 80/80 (20 pelo reconciliador) |

Os números variam entre execuções: uma segunda rodada com 40 alunos, depois do
último ajuste, deu despacho p95 de 0,78 s e registro p95 de 0,37 s. As linhas
"antes da R2" usaram o mesmo teste, sem abas fechadas. Na R2 há menos
consultas de alunos durante a rajada, então a comparação favorece um pouco o
despacho. Com 40 alunos, todas as avaliações estavam no banco 4,2 s após o
início; com 80, em 5,7 s. Em todos os cenários: nenhum 5xx, clique duplo nunca
criou segunda tentativa nem segundo POST, e o progresso docente final mostrou
todos completos.

Sem a fila na turma, o limite agora é o pool de 5 conexões. Com 40 alunos
sobra margem. Com 80, o despacho já leva quase 2 s. Para turmas maiores, o
primeiro ajuste seria aumentar o pool, medindo de novo.

## Verificação

| Verificação | Resultado |
| --- | --- |
| `./scripts/api test` (Docker, sem rede no Jest) | **596/596**, 25 suítes |
| `./scripts/api test-db` (PostgreSQL tmpfs) | **236/236**, 13 suítes |
| `./scripts/api test-load` (40 e 80 alunos) | aprovado nos dois tamanhos |
| `./scripts/test-backend-real` (Judge0 real) | 41/41 operações, 137 requisições, 9 execuções reais |
| `contracts:check` / `contracts:verify` | 0.3.0 aprovado / consumidor isolado aprovado |
| Smoke de `dist/main.js` (banco descartável, reconciliador a 1 s) | pronto; com o banco parado, uma linha `reconciler_failed` por passada, só classe/código, e a API segue viva (prontidão 503) |

Testes novos: categoria e indicadores `NOT_DISPATCHED`; progresso que ignora a
tentativa não despachada mais recente; colega registrando enquanto os locks de
outro registro estão presos; mesmo aluno esperando o próprio lock e recebendo a
cota; três envios simultâneos do mesmo aluno com exatamente um aceito; o
reconciliador concluindo uma rodada sem consulta do aluno, respeitando a
reserva dele, sem despachar e expirando despacho parado; repetição única no
P2002; agendamento, falhas e desligamento do reconciliador; validação de
`EVALUATION_RECONCILER_MS`. Não há migração nova. Evidências em
[R2.json](evidencias/R2.json).

## Limitações

- Reavaliação ainda não existe. Quando existir, uma rodada 2 ainda não
  despachada de uma tentativa já avaliada aparecerá como `NOT_DISPATCHED`; a
  regra do progresso precisará ser revista nessa etapa.
- A busca de rodadas pendentes percorre `CaseResult` sem índice por estado.
  Para o volume do TCC isso é irrelevante.
- Se o executor perder um token e continuar respondendo "na fila", o
  reconciliador segue perguntando por essa rodada (no máximo 20 por passada,
  em rodízio). A cota da R1 libera o aluno após 120 s.
- Cada processo da API roda seu próprio reconciliador. A reserva evita GET
  duplicado, mas com vários processos o número de passadas se multiplica.
- O teste de carga usa executor simulado e não mede a vazão do Judge0 real.
