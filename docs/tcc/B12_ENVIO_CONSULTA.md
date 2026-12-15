# B12 — envio e consulta HTTP diretos

Entrega de 2 de dezembro de 2026. Liga as tentativas/rodadas B11 ao adapter B10,
sem fila, worker ou outbox próprios. O código roda exclusivamente no Judge0.
B13 continua responsável por percentual, feedback por caso e listas/histórico
paginados. A prática anônima E01 mantém seu contrato independente.

## Fluxo e contrato público

O cliente registra primeiro a solução pela B11 e depois solicita o despacho.
Separar as duas operações preserva o registro idempotente e permite retomar uma
tentativa PREPARED criada antes desta etapa. Nenhum GET envia código ao motor.

| Operação | Acesso e efeito |
| --- | --- |
| `POST /api/activities/:activityId/attempts` | B11 preservada: registra código/versão/rodada/casos, com requestId, sem HTTP ao executor |
| `GET /api/attempts/:id` | B11 preservada: código/metadados autorizados, sem polling |
| `POST /api/attempts/:id/dispatch` | Próprio aluno com matrícula ativa; corpo vazio; tenta despachar a rodada vigente uma única vez; 200 com resumo operacional |
| `GET /api/attempts/:id/evaluation` | Próprio aluno ativo ou professor da turma; consulta tokens conhecidos quando permitido; persiste e retorna resumo operacional |

POST exige sessão e CSRF B05. Campos como código, versão, casos, tokens, força
ou retry são recusados no despacho: tudo vem do registro/versão no servidor.
IDs são UUIDs validados; recursos de outro aluno/turma retornam 404; professor
não pode despachar pelo aluno (403). Matrícula é revalidada na reserva de envio,
inclusive se revogada durante a descoberta dos metadados. Após HTTP, a resposta
é novamente filtrada pelo vínculo atual. Respostas e rejeições são no-store.

Uma atividade encerrada não aceita novo código, conforme B11. O despacho de
código imutável já aceito antes do encerramento permanece permitido, com
matrícula ativa: não altera código, versão nem instante de aceitação. Repetir o
registro B11 continua sendo apenas recuperação; não inicia despacho ou rodada.

Exemplo do novo resumo, sem tokens ou dados de casos:

```json
{
  "attemptId": "b1200000-0000-4000-8000-000000000001",
  "run": { "id": "b1200000-0000-4000-8000-000000000002", "number": 1 },
  "state": "PROCESSING",
  "canDispatch": false,
  "pollAfterMs": 1000
}
```

| Estado | Significado técnico |
| --- | --- |
| READY | Todos os casos previstos estão PREPARED e não houve reserva de envio |
| PROCESSING | Há envio pendente de confirmação ou tokens QUEUED/RUNNING |
| FINISHED | Todos os casos previstos têm resultado técnico COMPLETED persistido; isso inclui respostas erradas/erros de programa e não indica acerto de todos |
| INCOMPLETE | Bateria inválida/incompleta ou ocorrência operacional: rejeição, aceitação incerta ou erro do executor; pode ainda haver tokens a consultar |

`pollAfterMs` é o intervalo mínimo sugerido para nova consulta enquanto há
trabalho consultável/em envio; null indica ausência de polling útil naquele
momento. INCOMPLETE com tokens ainda ativos pode ter intervalo não nulo. Não
são retornados quantidade/IDs de casos, entradas, gabaritos, stdout, stderr,
compilação, tokens, linguagem numérica, metadados privados ou percentual. O
resumo é igual para aluno e professor autorizado. B13 definirá as projeções de
feedback e a consolidação; FINISHED não significa nota ou percentual final.

## Reserva e despacho

`AttemptExecutionService` coordena HTTP; `AttemptExecutionStore` concentra
transações, condições de atualização e seleção privada; `attempt-access.ts`
centraliza o escopo compartilhado com a leitura B11. A política pura produz
somente um resumo operacional, sem regras de pontuação.

1. Autorizar antes de qualquer chamada ao executor. Se a rodada já saiu de
   PREPARED ou tem reserva durável, devolver resumo sem novo POST/metadados.
2. Descobrir `/version` textual e Python 3 via B10. Falha nesta fase mantém READY,
   sem submissão: uma nova ação explícita de despacho pode tentar novamente.
3. Em transação curta: bloquear Classroom como B06 e revalidar matrícula;
   bloquear a rodada; verificar bateria completa (1–20, todos os casos da versão);
   gravar metadados e instante da reserva; mudar TODOS os casos PREPARED para
   DISPATCHING. Se falhar, não chamar POST.
4. Após COMMIT, construir o lote da versão fixa, com código aceito, stdin e
   esperado de cada caso, Python descoberto, limites CPU/parede/memória da versão
   e sandbox B10. Fazer exatamente um POST em lote, sem wait, retry ou fallback.
5. Salvar cada confirmação independentemente. Token confirmado → QUEUED;
   rejeição explícita → REJECTED; resposta incerta → DISPATCH_UNCERTAIN.
   Falhar ao salvar um item não reverte os tokens dos outros. Token já ligado
   a outro caso/rodada não é transferido: o item fica incerto com código interno.
6. Responder somente depois de tentar persistir todas as confirmações.

A nova tabela `EvaluationRunTransport`, opcional e inicializada sob demanda,
separa coordenação mutável da identidade imutável B11. Guarda início de
despacho, languageId, versão do executor, próximo polling e identidade da
reserva de consulta. O PostgreSQL impede trocar/resetar início e metadados de
um despacho iniciado. Não é fila ou outbox e não causa execução autônoma.

As confirmações usam ID interno de CaseResult; B10 valida cardinalidade/posição
na criação e token na consulta. IDs/pares não correspondentes não são aplicados.
Respostas parciais não eliminam confirmações independentes. Bateria sem reservas
completas nunca é reduzida para obter aparência de conclusão.

## Incerteza, falhas e retomada

SQL e HTTP não são atômicos. Uma queda após a reserva e antes/durante/depois do
POST pode deixar DISPATCHING sem token. Após **30 segundos**, uma consulta ou
repetição do comando marca apenas esses itens antigos como DISPATCH_UNCERTAIN.
Isso nunca libera a reserva para outro POST. Uma confirmação atrasada do POST
original ainda pode fixar o token (QUEUED) ou a rejeição (REJECTED); nenhuma
execução nova é criada para confirmar o envio anterior.

Se salvar um token falhar, as demais gravações continuam. O endpoint retorna
503 sanitizado com attemptId; consultar a avaliação preserva tokens já salvos.
O token cuja gravação foi perdida pode ser irrecuperável nesta arquitetura. Não
há busca automática de submissões por código nem promessa de exactly-once no
motor. A API garante uma única tentativa de POST por rodada sob seu protocolo.

Uma nova intenção explícita do aluno usa o registro B11 com outro requestId,
se a atividade ainda estiver OPEN. Isso cria outra tentativa rastreável, sem
reescrever a anterior. Não há reenvio automático ou comando público de
reavaliação nesta etapa. Falha operacional não vira resposta errada/zero.

## Consulta limitada

Cada GET `/evaluation` pode fazer **um** GET batch B10 dos tokens QUEUED/RUNNING.
Não há laço de polling nem retry dentro da requisição. B10 limita cada chamada
a 5 segundos e o corpo a 2 MiB. A descoberta inicial pode usar dois GETs de
metadados, também limitados a 5 segundos cada, antes do POST de até 5 segundos.

Uma reserva no PostgreSQL impede consultas concorrentes da mesma rodada entre
abas/usuários/processos. Durante HTTP/persistência, ela dura até **15 segundos**;
após sucesso (inclusive resposta indisponível), o intervalo é **1 segundo**.
Se a API cair ou a gravação falhar, a reserva expira sem ação em background.
Desde a R2, o reconciliador usa esta mesma reserva.
Uma requisição antiga não libera a reserva de uma requisição mais recente.

GETs ausentes/malformados/transitoriamente indisponíveis preservam estado e
token. Respostas válidas avançam QUEUED → RUNNING/COMPLETED/ERROR, sem regressão.
Resultados terminais ficam no banco; leituras posteriores não chamam o motor.
Atualizações condicionais protegem também contra respostas atrasadas. Status
13/desconhecido mantém erro operacional e avaliação INCOMPLETE, sem resultado
aceito artificial. Casos ausentes continuam previstos no conjunto original.

Fechar a página pausa as consultas educacionais; as execuções já aceitas
continuam no Judge0. Reabrir a página e consultar usa os tokens persistidos.
Sem consultas, não existia atualização em segundo plano no Nest. Desde a R2, o
reconciliador em processo consulta essas rodadas sozinho
([R2](R2_PROGRESSO_CONCORRENCIA.md)).

## Migração e verificação

A migração `20261202000200_attempt_transport` é aditiva: tabela, FK, check e
trigger de metadados. Também amplia o trigger B11 para aceitar rejeição tardia
confirmada do envio original. Não modifica código, rodadas, casos ou dados
anteriores; o teste de replay compara registros B11 em schema descartável.

`./scripts/api test` aprovou **445 testes rápidos em 17 suítes**, incluindo
26 novos B12, além de geração do Prisma, typecheck e build em Docker.
`./scripts/api test-db` aprovou **189 testes de integração em 11 suítes**,
incluindo 29 novos B12. Migrações aplicadas duas vezes (segunda sem pendências),
replay B11 aprovado e stack temporária removida ao terminar.
A migração não foi aplicada ao banco de desenvolvimento; será aplicada na
próxima inicialização por `./scripts/api up`, sem reset.

Os resultados atuais estão em [evidencias/B12.json](evidencias/B12.json).
Testes rápidos usam Docker sem rede externa. Integração usa API/sessões,
Prisma/PostgreSQL descartável e o adapter B10 real contra servidor HTTP
sintético. Cobrem concorrência, versão fixa/limites, falhas parciais, timeout,
crash simulado, confirmação tardia, gravação parcial de tokens, retomada,
proteção terminal, matrícula e dados ocultos impressos em todos os diagnósticos.
Não foram usados banco/contas de desenvolvimento, nem iniciados os serviços
locais Judge0/Rails/API/frontend. Execução no Judge0 real não foi revalidada nesta
fatia; a evidência B10 permanece histórica, distinta da integração atual.

Referências técnicas: [bloqueios no PostgreSQL 16](https://www.postgresql.org/docs/16/explicit-locking.html)
e [transações/controle de concorrência Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions).

Próxima tarefa: **B13 — consolidação e APIs de consulta**. A interface React de
envio/avaliação continua em etapa própria.

Atualização posterior: [B13](B13_CONSOLIDACAO_CONSULTAS.md) acrescenta resultados consolidados, feedback e consultas, preservando os resumos/rotas de transporte descritos aqui. Próxima tarefa ativa: B14.
