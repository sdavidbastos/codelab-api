# B06 — turmas e matrículas

Entrega de 14 de novembro de 2026, somente no backend `codelab-api`.

## Rotas e permissões

Todas as rotas exigem sessão autenticada B05 e usam `Cache-Control: no-store`.
Todas as mutações exigem `X-CSRF-Token`, além do cookie HttpOnly da sessão.

| Método | Rota | Permissão e resultado |
| --- | --- | --- |
| POST | `/api/classrooms` | Professor cria turma sob sua responsabilidade; 201 |
| GET | `/api/classrooms` | Professor lista as próprias; aluno lista as matrículas ativas; 200 |
| GET | `/api/classrooms/:id` | Responsável docente ou aluno com matrícula ativa; 200 |
| PATCH | `/api/classrooms/:id` | Somente o professor responsável edita nome/descrição; 200 |
| POST | `/api/classrooms/:id/enrollments` | Responsável matricula aluno existente pelo e-mail; 201 |
| GET | `/api/classrooms/:id/enrollments` | Somente responsável lista os participantes ativos; 200 |
| DELETE | `/api/classrooms/:id/enrollments/:studentId` | Responsável revoga matrícula, preservando o registro; 204 |

Identidade e papel do ator vêm da sessão consultada no servidor. Não há
identidade docente em parâmetros de escrita, diretório global de usuários,
listagem pública de turmas ou matrícula por iniciativa do aluno. O professor
informa o e-mail já conhecido de uma conta STUDENT cadastrada pela B04.
Conta inexistente e conta docente têm a mesma resposta 404 de aluno não encontrado.
O vínculo com a turma é verificado antes dessa procura.

Sessão ausente/anônima/expirada/revogada → 401. Aluno tentando administrar ou
consultar participantes → 403. Outra turma ou turma inexistente → 404 para
consultas de detalhe e operações docentes. Aluno sem matrícula ativa também
recebe 404 no detalhe. Matrícula ativa duplicada → 409. Entrada inválida ou
campo extra → 400. Falha operacional de banco → 503 sanitizado.

## Dados e projeções

Criação de turma:

```json
{
  "name": "LP1 — 2026.2",
  "description": "Prática de programação em Python 3."
}
```

- `name`: obrigatório, 3–120 caracteres, sem controles; remove espaços nas
  extremidades. Nomes podem se repetir em turmas independentes.
- `description`: opcional, string de até 2000 caracteres, padrão vazio.
  Espaços/Unicode são preservados. Null não substitui uma string vazia.
- PATCH aceita um ou ambos os campos; corpo vazio é rejeitado. Não permite
  transferir responsabilidade, alterar IDs, datas ou matrículas pelo corpo.
- IDs de rota são UUIDs validados antes do serviço.

Resposta de turma: `id`, `name`, `description`, `teacher: { id, name }`,
`createdAt`, `updatedAt`. Professor e aluno recebem essa projeção explícita:
não contém e-mail docente, participantes, senhas, sessões ou dados de outras turmas.

Matrícula:

```json
{ "email": "aluno@example.test" }
```

E-mail é normalizado para minúsculas e sem espaços nas extremidades, como no
cadastro/login. Deve ser válido e ter até 254 caracteres. O campo identifica
o aluno que será matriculado; nunca define a identidade do ator da requisição.

A resposta de matrícula e as linhas da lista docente contêm `id`, `createdAt`,
`updatedAt`, `student: { id, name, email }`. **Para revogar, use `student.id` na
rota, e não o `id` da matrícula.** O aluno não acessa essa lista, mesmo que
pertença à turma; detalhe e listagem de turmas não expõem dados dos colegas.

## Paginação e escopo

Ambas as listas retornam `{ items, total, page, pageSize }`, com `page` padrão 1
(até 1000000) e `pageSize` padrão 20 (máximo 50). Turmas aceitam também `search`
por nome, sem distinção de maiúsculas/minúsculas, até 100 caracteres. A lista de
participantes aceita somente paginação. Filtros por ator fornecidos pelo cliente
como `teacherId`, `studentId` e `role` são rejeitados.

Escopo é aplicado na consulta ao banco, antes de paginação e contagem. Um aluno
pode pertencer a várias turmas de professores diferentes. O professor consulta
somente as turmas sob sua responsabilidade. Ordenação de turmas usa criação
decrescente, e participantes usam criação crescente; UUID desempata ambas.
Itens e total usam a mesma transação RepeatableRead, com snapshot consistente.

## Persistência, concorrência e revogação

A migração aditiva `20261114000100_classrooms_enrollments` cria:

- `Classroom`, com responsável obrigatório, nome, descrição e datas.
- `Enrollment`, com turma, aluno, datas e `revokedAt` opcional.

A chave única `(classroomId, studentId)` no PostgreSQL impede duplicação,
inclusive por escritas externas à API. As FKs são restritivas: não apagam
vínculos silenciosamente se alguém tentar excluir uma turma ou conta vinculada.
Nenhum dado anterior de usuários, questões, sessões ou execuções é alterado.

Matrícula e revogação são transações que bloqueiam a linha da turma com
`SELECT ... FOR UPDATE`, já filtrando o professor responsável. Requisições
concorrentes se serializam; duas matrículas do mesmo aluno retornam 201/409.
A transação não altera a data da turma apenas para adquirir o bloqueio.
Falha de gravação não deixa uma matrícula parcial nem muda o acesso do aluno.

DELETE marca `revokedAt`; não exclui a linha. Repetir a revogação de um vínculo
existente retorna 204 sem mudar novamente as datas. Vínculo inexistente → 404.
Após a revogação, novas consultas do aluno deixam de ver aquela turma; sua sessão
e suas matrículas em outras turmas continuam válidas.

Uma nova matrícula após revogação reativa a mesma linha, com o mesmo ID e
`createdAt`, limpa `revokedAt` e atualiza `updatedAt`. Esses campos preservam
a identidade do vínculo e seu estado atual, não constituem um histórico completo
de todos os ciclos de matrícula. Ainda não há atividades/tentativas associadas.

## Uso local

1. Execute `./scripts/api up` para reconstruir a API e aplicar a migração sem reset.
2. Crie o professor com `./scripts/api create-teacher`; alunos usam `POST /api/users`.
3. No cliente HTTP com cookie jar, faça o fluxo de login da [B05](B05_SESSOES_AUTORIZACAO.md).
4. Com sessão docente e CSRF renovado, envie o JSON de turma para POST `/api/classrooms`.
5. Use o ID retornado para matricular o aluno pelo e-mail e consultar a lista.
6. Em uma sessão de aluno separada, GET `/api/classrooms` e GET do detalhe
   mostram somente as turmas com matrícula ativa.

Não exponha cookie jar, senhas ou CSRF em arquivos versionados ou argumentos de
comando. Configurações privadas continuam em `.local`; o teste de integração
usa exclusivamente `TEST_DATABASE_URL` em infraestrutura descartável.

## Verificação e limites da entrega

- Tipos/build aprovados e **195 testes rápidos** Jest/Supertest aprovados;
  40 cobrem o transporte, DTOs, guards e CSRF das rotas B06 com serviços simulados.
- **88 testes de integração** aprovados, sendo 24 de B06, em PostgreSQL
  descartável com sessões reais; inclui o conjunto anterior B05/Q01/E01.
- Migrações aplicadas duas vezes no teste, sem pendências na segunda execução.
- Verificados: escopo em detalhes/listas/totais, privacidade dos participantes,
  acesso cruzado, matrícula única no banco/API, concorrência, revogação por turma,
  reativação, preservação após reinício, rollback após falha real de gravação,
  FKs restritivas, CSRF e respostas de infraestrutura sanitizadas.
- B06 não envia programas ao Judge0. A regressão E01 usa adapter HTTP simulado;
  não houve nova execução real no sandbox ou verificação de navegador nesta etapa.

Não há tela React de turmas/matrículas nem formulário de login nesta fatia.
Não há convite/código de entrada, autoinscrição, exclusão/transferência de turma,
atividades, bateria oculta, entregas ou nota. E01/F01 mantêm a prática anônima.
Próxima tarefa: **B07 — exercícios e versões**, aproveitando Q01 sem declarar
seu congelamento após publicação como versionamento completo.

Evidências: [B06.json](evidencias/B06.json). A CI permanece configurada somente
localmente, sem publicação ou execução remota.

Referências: [guards NestJS](https://docs.nestjs.com/guards) e
[transações Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions).
