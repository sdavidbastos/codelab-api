# B11 — tentativas e rodadas

Entrega de 2 de dezembro de 2026. A fatia registra uma solução educacional de
aluno matriculado, fixando atividade, versão e matrícula. Não chama o Judge0:
despacho e consulta técnica pertencem à B12; consolidação, listas paginadas e
feedback por caso pertencem à B13. A prática anônima E01 continua independente.

## Contrato HTTP

| Operação | Acesso e resultado |
| --- | --- |
| `POST /api/activities/:activityId/attempts` | STUDENT com matrícula ativa e atividade OPEN; registra tentativa, rodada 1 e todos os casos em transação; responde 201 |
| `GET /api/attempts/:id` | Próprio aluno com matrícula ativa ou professor responsável pela turma; responde 200 com código e metadados das rodadas |

O POST exige sessão/CSRF e somente dois campos:

```json
{
  "requestId": "b1100000-0000-4000-8000-000000000001",
  "sourceCode": "print(input())\n"
}
```

`requestId` é UUID gerado pelo cliente para uma intenção de registro. Repetir o
mesmo aluno/atividade/UUID e código exato retorna a mesma tentativa (201), sem
nova rodada, casos ou datas. Código diferente com a mesma chave retorna 409.
UUIDs são comparados pelo tipo UUID do PostgreSQL, inclusive variantes de caixa.
Uma nova intenção usa outro UUID; isso não deduplica por conteúdo do código.
A chave de registro não autoriza repetição de POST ao executor.

A repetição continua permitida após CLOSED, pois apenas recupera o registro já
aceito. Uma nova tentativa CLOSED retorna 409. Matrícula revogada impede tanto
registro quanto repetição e leitura pelo aluno (404); reativação restaura acesso
ao mesmo histórico. Professor continua consultando registros da própria turma.
DRAFT, recurso inexistente e recursos sem vínculo retornam 404. Professor não
registra solução em nome do aluno (403); identidade e versão vêm do servidor.

Código tem de 1 a 20000 unidades UTF-16, alinhado ao transporte B10, exige conteúdo não
branco e não admite NUL nem UTF-16 inválido. Preservam-se indentação, quebras de
linha e Unicode, sem trim ou normalização. Campos extras são rejeitados. A
linguagem, limites e bateria são os da versão vinculada à atividade.

A resposta contém somente `id`, `activityId`, `questionVersionId`, `sourceCode`,
`createdAt`, `runs` e `currentRun`. Cada rodada contém `id`, `number`, `createdAt`;
a de maior número é a vigente. Não inclui requestId, matrícula, tokens, IDs ou
quantidade de casos ocultos, entradas, gabaritos, resultados ou percentual.
A projeção não seleciona `CaseResult`, inclusive para o professor nesta etapa.
As rotas e suas rejeições usam `Cache-Control: no-store`/`Pragma: no-cache`.
Não há edição/exclusão de tentativas ou comando público de reavaliação.

## Persistência e consistência

- `Attempt`: código e instante imutáveis, aluno, matrícula, atividade, versão e
  UUID de registro. Unicidade em aluno/atividade/requestId.
- `EvaluationRun`: número positivo único por tentativa e versão fixa. A primeira
  nasce com a tentativa; o modelo comporta outras rodadas sem substituir as
  anteriores. O fluxo público para criá-las será definido nas próximas fatias.
- `CaseResult`: uma reserva por rodada/caso da versão, incluindo PUBLIC/HIDDEN,
  inicialmente PREPARED e sem token/resultado. Token UUID único e JSON privado
  ficam preparados para a B12.

Chaves estrangeiras compostas impedem vincular tentativa a atividade/versão ou
matrícula/aluno/turma incompatíveis, bem como inserir caso de outra versão em
uma rodada. Referências usam RESTRICT/NO ACTION. Não são copiados dados do
editor mutável; a referência é o snapshot publicado da B07/B08.

O registro bloqueia primeiro Classroom (mesmo protocolo B06), revalida matrícula
e depois bloqueia Activity (mesma linha do encerramento B09). Assim, matrícula
revogada ou atividade encerrada antes da aceitação impede nova tentativa. A
repetição concorrente é serializada antes da verificação da chave. Tentativa,
rodada e bateria inteira são criadas na mesma transação; falha em qualquer caso
reverte tudo. Não há HTTP, tarefa em memória, fila ou worker nessa transação.

Triggers impedem alterar tentativa, metadados da rodada, identidade do caso ou
token já associado. Estados terminais COMPLETED/REJECTED/ERROR preservam
estado/resultado/erro. O envelope técnico exige token em QUEUED/RUNNING/COMPLETED,
resultado objeto apenas em COMPLETED e nenhum resultado nos outros estados.
As transições persistentes permitidas são:

| Origem | Destinos além da repetição do estado |
| --- | --- |
| PREPARED | DISPATCHING |
| DISPATCHING | QUEUED, DISPATCH_UNCERTAIN, REJECTED, ERROR |
| DISPATCH_UNCERTAIN | QUEUED, somente para confirmação do envio original |
| QUEUED | RUNNING, COMPLETED, ERROR |
| RUNNING | COMPLETED, ERROR |
| COMPLETED, REJECTED, ERROR | Nenhum |

A B11 não executa essas transições técnicas pela API. A B12 deve fazê-las com
atualizações condicionais, antes/depois do HTTP, mantendo tokens já conhecidos.
Confirmar envio incerto não significa reenviar código. A B13 deve manter
falhas operacionais sem percentual final artificial e usar todos os casos
previstos no denominador. Estado de execução não equivale a nota.

A migração é aditiva: cria três tabelas, enum, índices, FKs, checks e triggers;
não altera conteúdo nem remove tabelas anteriores. Imutabilidade protege UPDATE
na persistência e não pretende impedir operações administrativas explícitas de
retenção/remoção. Não existe exclusão pela API.

## Verificação

`./scripts/api test` aprovou **419 testes rápidos em 15 suítes**, incluindo
30 novos B11, além de geração do Prisma, typecheck e build em Docker.
`./scripts/api test-db` aprovou **160 integrações em 10 suítes**, incluindo
20 novas B11. O deploy de migrações foi executado duas vezes (a segunda sem
pendências), e a stack temporária foi removida ao final.
Não houve chamada ao Judge0 pela B11 nem alteração do frontend. A migração não
foi aplicada ao banco de desenvolvimento nesta sessão; os serviços que estavam
parados permanecem parados. `./scripts/api up` aplicará a migração na próxima
inicialização local, sem reset.

Comandos e resultados da execução atual são registrados em
[evidencias/B11.json](evidencias/B11.json). Os testes usam exclusivamente
TEST_DATABASE_URL no PostgreSQL descartável de `./scripts/api test-db`.

Cobertura nova: sessão/CSRF/papéis/DTO, gravação completa, idempotência concorrente,
versão fixa após republicação, revogação/reativação, acesso cruzado, rollback por
falha no último agregado, retomada após reinício, unicidade, FKs compostas,
imutabilidade, estados terminais e erros reais de conexão sanitizados. Saídas
sintéticas contendo entrada oculta em stdout/stderr/compilação e tokens UUID
continuam ausentes das respostas. Uma fixture de segunda rodada verifica o
histórico, sem afirmar que um comando público de reavaliação foi entregue.
Migração também é reaplicada sobre dados B09 em schema descartável.

Referências técnicas consultadas: [bloqueios de linha no PostgreSQL](https://www.postgresql.org/docs/16/explicit-locking.html)
e [restrições compostas no Prisma](https://docs.prisma.io/docs/orm/prisma-client/special-fields-and-types/working-with-composite-ids-and-constraints).
As regras educacionais continuam definidas no domínio local e na T05.

Próxima tarefa: **B12 — envio e consulta HTTP diretos**, utilizando os registros
B11 e o adapter B10. A interface de envio e a avaliação completa ainda não estão
entregues por esta fatia.

Atualização posterior: [B12](B12_ENVIO_CONSULTA.md) acrescenta despacho explícito e consulta operacional, preservando as rotas de registro/metadados descritas aqui. A próxima tarefa ativa está no plano do backend.
