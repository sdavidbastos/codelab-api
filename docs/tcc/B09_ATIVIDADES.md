# B09 — atividades por turma e versão publicada

Entrega da API em 19 de novembro de 2026. Relaciona turmas B06 a snapshots
B07/B08, com disponibilidade manual e leitura autorizada para alunos.
Esta etapa não cria tentativas nem executa soluções; o fluxo de envio/avaliação
continua nas B10–B13. A interface de atividades será uma fatia posterior.

## Contrato HTTP

Todas as rotas exigem sessão B05. Escritas exigem professor e CSRF.

| Método | Rota | Resposta |
| --- | --- | --- |
| POST | `/api/classrooms/:classroomId/activities` | Cria rascunho; 201 |
| GET | `/api/classrooms/:classroomId/activities` | Lista autorizada, paginada; 200 |
| GET | `/api/activities/:id` | Detalhe e projeção pública da versão; 200 |
| POST | `/api/activities/:id/open` | Abre manualmente; 200 |
| POST | `/api/activities/:id/close` | Encerra manualmente; 200 |

Corpo de criação:

```json
{
  "title": "Atividade 1 — entrada e soma",
  "description": "Leia o enunciado e os exemplos antes de resolver.",
  "questionVersionId": "UUID_DA_VERSAO_PUBLICADA"
}
```

`questionVersionId` é o **UUID do snapshot** obtido nas rotas de versões B07;
não é o UUID de `Question`, nem o número da versão. Cada atividade contém um
exercício versionado. O professor precisa ser responsável pela turma e autor
do exercício que originou a versão. Versões de outro autor, inexistentes ou
registros legados sem autor não podem ser vinculados. Um editor reaberto como
DRAFT não invalida seus snapshots anteriores: a atividade pode usar a versão 1
enquanto o professor prepara a versão 2.

Título é aparado e aceita 3–160 caracteres sem controles; descrição opcional
aceita até 5.000 caracteres, preservando espaços/Unicode. Identidades do ator,
turma no corpo, estado, datas, casos e código não são campos de criação.
Campos extras são recusados, assim como UUIDs inválidos. Open/close não recebem
campos no corpo; as datas são produzidas pelo servidor.

Vínculo turma/versão, título e descrição são definidos na criação e não têm
endpoint de edição/exclusão nesta fatia. Não há agendamento, prazo automático,
quantidade máxima de tentativas ou nota. Nova publicação do exercício não muda
uma atividade existente; para distribuir outra versão, crie outra atividade.

## Disponibilidade

| Estado atual | Ação | Resultado |
| --- | --- | --- |
| DRAFT | open | OPEN, registrando `openedAt` |
| OPEN | open | Idempotente, preservando estado/datas |
| OPEN | close | CLOSED, registrando `closedAt` |
| CLOSED | close | Idempotente, preservando estado/datas |
| DRAFT | close | 409, sem alteração |
| CLOSED | open | 409; encerramento é terminal |

DRAFT tem ambas as datas nulas; OPEN tem abertura e fechamento nulo;
CLOSED tem ambas e `closedAt >= openedAt`. O banco também restringe essas
combinações. O encerramento fecha a disponibilidade; leitura autorizada de
uma atividade encerrada permanece possível. **O endpoint de enviar solução
ainda não existe**: B11/B12 devem verificar matrícula ativa e status OPEN
novamente, na aceitação da tentativa, serializando-a com o encerramento.
Consultar uma atividade não autoriza automaticamente uma tentativa futura.

## Autorizações e projeções

- Professor administra e consulta somente atividades das próprias turmas.
- Aluno consulta somente atividades OPEN/CLOSED em turmas com matrícula ativa.
  DRAFT não aparece no detalhe, listas, buscas ou totais discentes.
- Matrícula revogada retira acesso a detalhes e lista da turma; reativação
  restaura apenas o acesso elegível. Estar matriculado em outra turma não basta.
- Visitante recebe 401; aluno tentando criar/abrir/encerrar recebe 403.
  Recurso fora do vínculo/autoria, inexistente ou rascunho não visível recebe 404.
- Todas as respostas sob `/api/activities` e `/api/classrooms` usam no-store e
  no-cache, inclusive erros. Isso complementa a autorização por recurso.

Listagem aceita `page` (padrão 1, máximo 1.000.000), `pageSize` (padrão 20,
máximo 50), `status` e `search` pelo título (até 100 caracteres, sem distinção
de maiúsculas/minúsculas). Ordem: criação decrescente e ID decrescente.
Itens e total pertencem ao mesmo snapshot RepeatableRead. Um aluno que filtra
DRAFT na própria turma recebe lista/total vazios, sem indicar quantos rascunhos
o professor possui. Turma sem vínculo ativo retorna 404.

Resumos contêm ID, título, descrição, estado/datas, turma `{id, name}` e metadados
públicos da versão: ID, questão, número, título, linguagem, política e publicação.
Não carregam casos nem contagens de testes privados.

O detalhe acrescenta o conteúdo da versão em `questionVersion`, selecionando
somente casos PUBLIC no banco e passando pela lista de campos explícita B08.
Os casos públicos são renumerados sem lacunas. O mesmo contrato seguro é servido
a professor/aluno; casos completos continuam na autoria docente de Questions.
Não há IDs/valores/explicações ocultos, e-mails de colegas, tokens ou dados do motor
em respostas de atividade. Conhecer IDs da versão não concede acesso às rotas
docentes, que mantêm seus próprios guards.

## Consistência e persistência

`Activity` guarda FKs restritivas para Classroom e QuestionVersion. Não duplica
o enunciado ou os testes: o snapshot já é independente e imutável pela API.
Não há vínculo com o conteúdo mutável do editor.

Criação verifica a responsabilidade da turma sob o mesmo bloqueio da B06 e
verifica autoria da versão antes de inserir, tudo em transação. Abertura e
encerramento bloqueiam a linha da atividade com filtro do professor responsável.
Chamadas repetidas/concorrentes não recriam datas nem reabrem CLOSED. Falha
em qualquer escrita reverte a transação e retorna erro 503 sanitizado, sem SQL,
credenciais ou conteúdo privado em mensagens/logs.

POST de criação não tem chave de idempotência nesta etapa. O cliente futuro
deve bloquear envio pendente e não repetir automaticamente uma criação cuja
confirmação se perdeu; abrir/encerrar são as ações explicitamente idempotentes.

`20261119000200_activities` cria enum, tabela, índices, FKs e CHECK de ciclo de
vida. Não altera linhas existentes de turmas, questões, versões ou usuários.
Aplicar com `./scripts/api up`, sem reset/schema push/exclusão de volumes.

## Verificação

- TypeScript/build aprovados; **315 testes rápidos em 13 suítes**, incluindo
  36 novos cenários HTTP/DTO, sessão, papel, CSRF, parâmetros e cache.
- **140 testes reais de integração em 9 suítes**, incluindo 19 da B09 com
  PostgreSQL descartável, sessões HTTP reais e dados inteiramente sintéticos.
- Criação, DRAFT invisível, abertura/fechamento idempotentes, leitura de CLOSED,
  preservação de versão 1 após versão 2, vínculo por matrícula/revogação/reativação,
  acesso cruzado, filtros/paginação/totais e projeção sem casos ocultos.
- Concorrência de open/close, rollback após falhas reais de criação/abertura,
  restrições de banco, perda de conexão e persistência após reinício da aplicação.
- Replay da migração sobre dados B08 em schema temporário com rollback: dados
  anteriores preservados e tabela nova vazia. Migrações aplicadas duas vezes
  na stack descartável, sem pendências na segunda execução.
- Não usa o banco de desenvolvimento para testes nem envia código ao Judge0.
  Esta evidência de API não conclui o fluxo visual ou as tentativas educacionais.

```bash
./scripts/api test
./scripts/api test-db
./scripts/api up
./scripts/api db-status
```

Evidências: [B09.json](evidencias/B09.json). Antes da implementação foram criados
os commits locais B08 `ddcdedf` e F04 `18093bc`, sem push. A B09 é registrada em commit local próprio, usando Conventional Commits
com mensagem em inglês, sem novo push. Próxima fatia visual: atividades no React; próxima
tarefa da API: B10, complementando o adapter HTTP para a avaliação educacional.
