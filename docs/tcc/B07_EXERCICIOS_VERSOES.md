# B07 — exercícios e versões publicadas

Entrega de 14 de novembro de 2026 no backend `codelab-api`.

A Q01 foi evoluída no mesmo módulo `Questions`, preservando os IDs, o conteúdo
e as rotas existentes. `Question` é a identidade do exercício e seu conteúdo
atual de edição; `QuestionVersion` guarda cada publicação independente.
Nenhuma rota permite editar ou excluir uma versão publicada.

## Fluxo e contrato

Todas as rotas abaixo exigem sessão TEACHER e autoria, como na B05. Mutações
exigem cookie HttpOnly e `X-CSRF-Token`. Outro autor → 404; aluno → 403;
sessão ausente/expirada → 401. Não há projeção de atividade para aluno nesta etapa.

| Método | Rota | Resultado |
| --- | --- | --- |
| POST | `/api/questions` | Cria exercício em rascunho, sem versões; 201 |
| GET | `/api/questions` | Lista paginada dos exercícios do autor; 200 |
| GET | `/api/questions/:id` | Conteúdo atual de edição, estado e última versão numerada; 200 |
| PATCH | `/api/questions/:id` | Edita somente DRAFT; 200 |
| POST | `/api/questions/:id/publish` | Publica o rascunho como próximo snapshot numerado; 200 |
| POST | `/api/questions/:id/draft` | Abre edição após publicação sem modificar o histórico; 200 |
| GET | `/api/questions/:id/versions` | Lista resumos paginados do histórico; 200 |
| GET | `/api/questions/:id/versions/:versionNumber` | Snapshot completo e seus casos públicos ordenados; 200 |
| DELETE | `/api/questions/:id` | Exclui somente rascunho que nunca foi publicado; 204 |

Sequência mínima no cliente HTTP com cookie jar:

1. Faça login docente conforme [B05](B05_SESSOES_AUTORIZACAO.md).
2. Crie um exercício com o [JSON de preenchimento](examples/question.json).
3. Edite com PATCH e publique com POST `/:id/publish`, sem campos no corpo.
4. Consulte GET `/:id/versions/1` para recuperar a primeira publicação.
5. Para revisar, envie POST `/:id/draft`, depois PATCH no mesmo exercício e
   publique novamente. GET `/:id/versions/2` recupera a revisão; a versão 1 permanece intacta.

`latestVersionNumber` inicia em 0 e cresce na publicação bem-sucedida. A primeira
versão é 1; a chave `(questionId, number)` é única no PostgreSQL. Cada snapshot
tem também UUID próprio, adequado para futuras referências de atividade/tentativa.
O número de rota aceita inteiro decimal positivo, até 2147483647.

Publicação exige ao menos um caso público, como na Q01. Se já está PUBLISHED,
repetir o POST retorna o mesmo conteúdo, sem criar outra versão ou mudar datas.
POST draft em DRAFT retorna o rascunho existente, preservando edições e datas.
Em PUBLISHED, abre DRAFT com `publishedAt = null`, mantendo conteúdo/casos atuais
e `latestVersionNumber`. A publicação anterior continua em seu snapshot.

O filtro `status` em GET questions descreve o estado do editor atual: um exercício
com publicação anterior e novo rascunho aparece como DRAFT, com última versão
maior que zero. Consumidores futuros de atividades devem referenciar o UUID de
`QuestionVersion`, nunca usar o conteúdo mutável do editor como versão publicada.

## Conteúdo e limites

O snapshot guarda título, enunciado, objetivo, descrições de entrada/saída,
restrições textuais, código inicial, linguagem, os três limites abaixo, data de
publicação e cópias independentes dos casos públicos. IDs dos casos do rascunho
não são reutilizados no snapshot. Espaços, Unicode e saída esperada vazia são preservados.
Os limites existentes de campos/texto e de 20 casos da Q01 continuam válidos.

| Campo JSON | Padrão | Faixa aceita |
| --- | --- | --- |
| `language` | `python3` | Somente Python 3 |
| `cpuTimeLimitSeconds` | `2` | Inteiro 1–2 segundos |
| `wallTimeLimitSeconds` | `5` | Inteiro 1–5 segundos, maior ou igual a CPU |
| `memoryLimitKb` | `128000` | Inteiro 16384–128000 KB |

Limites são opcionais em criação/PATCH, mas não aceitam null, strings numéricas,
frações ou valores fora das faixas. PATCH valida campos parciais junto aos limites
persistidos; por exemplo, reduzir parede para 1 com CPU 2 retorna 400 sem alterar
nenhum campo. Os tetos seguem os valores já adotados na prática E01. O banco
restringe intervalos e a relação CPU/parede por CHECKs em rascunho e versão.

São configurações do exercício para a avaliação futura. A B07 não executa
programas nem muda o adapter ou os limites fixos de `/api/executions`. Rede,
processos, arquivos, descoberta do runtime e envio efetivo seguem a política do
executor e serão integrados nas tarefas de avaliação B10–B13.

Campos de autoria, estado, número/UUID de versão, datas ou parâmetros técnicos
Judge0 não são controlados pelo cliente. Publicar/abrir rascunho não recebe
alterações de conteúdo no corpo; faça PATCH explicitamente.

## Projeções e paginação

GET questions e seu detalhe acrescentam `latestVersionNumber`; o detalhe inclui
os limites explícitos. As demais projeções Q01 e sua ordenação são preservadas.

A lista de versões usa `page` (padrão 1) e `pageSize` (padrão 20, máximo 50), com
resposta `{ items, total, page, pageSize }` e ordem decrescente de número. Resumos
contêm IDs, número, título, linguagem, limites, publicação e quantidade de casos;
não contêm enunciado, código inicial ou entradas/gabaritos. Detalhe retorna o
conteúdo e casos públicos somente ao autor. Não há lista global ou busca por autor.

As consultas aplicam autoria também aos relacionamentos e totais. Listas usam
snapshot RepeatableRead para que linhas e contagem sejam consistentes. Erros de
banco são 503 genéricos, sem SQL, credenciais ou conteúdo dos casos em logs/respostas.

## Consistência e preservação

Edição, publicação e abertura de rascunho bloqueiam a mesma linha `Question`
com SELECT FOR UPDATE, filtrando também o autor. Publicação copia conteúdo e
casos e atualiza o agregado dentro de uma transação. Dois POSTs concorrentes de
publicação retornam o mesmo snapshot lógico, sem duplicar o número. Uma edição
concorrente entra inteira na publicação ou recebe 409 se a publicação veio antes.
Não se publica uma mistura de revisões nem uma bateria esvaziada pela edição.

Falha ao gravar um caso ou atualizar o agregado reverte snapshot, casos e
numeração. Não há tarefa de fundo, fila ou acesso ao banco/Redis do Judge0.

A aplicação só cria e consulta snapshots: não possui operações de atualização
ou exclusão de versões/casos publicados. O rascunho tem relações independentes;
limpar/substituir seus casos não afeta o histórico. FKs restritivas impedem remover
um exercício com versões ou uma versão com casos. Rascunho reaberto não permite
excluir um exercício já publicado. A imutabilidade descrita é o contrato da API;
administração direta de banco permanece fora dessas rotas.

## Migração Q01

`20261114000200_question_versions` adiciona limites/contador ao exercício e cria
`QuestionVersion`/`QuestionVersionTestCase`. Publicações Q01 existentes ganham
versão 1 com conteúdo, casos e data de publicação anteriores. Rascunhos não geram
versão automaticamente. IDs de exercício/casos originais, datas de criação/edição,
autoria, estado e demais tabelas são preservados. Novos IDs identificam os snapshots.

Registros sem autor continuam sem autor e inacessíveis aos docentes, conforme a
B05; não são apropriados automaticamente. A migração não duplica versões ao
reiniciar: Prisma registra sua aplicação, e o segundo deploy não tem pendências.
Execute `./scripts/api up` para reconstruir/aplicar sem reset e
`./scripts/api db-status` para verificar. Preserve os arquivos privados e volumes.

## Verificação

- **232 testes rápidos**, sendo 37 novos de limites, versões, validação de parâmetros,
  identidade, sessão e CSRF, com serviço simulado. Tipos/build aprovados.
- **107 testes de integração**, incluindo 19 de B07 com PostgreSQL descartável,
  sessões HTTP reais e os contratos anteriores de usuários, turmas, questões e execução.
- Cobertura de snapshots completos, históricos independentes, revisões, idempotência,
  concorrência, acesso cruzado, paginação, exclusão restrita, limites no banco e
  rollback após falhas reais em etapas intermediárias/finais da publicação.
- A migração real foi executada sobre tabelas Q01/B05 com fixtures de publicação
  legada e rascunho, em schema temporário dentro do banco de teste e com rollback.
  Conteúdo Unicode/vazio, datas, IDs e autor nulo foram conferidos.
- Migrações aplicadas duas vezes na stack descartável, sem pendências na segunda.
- Sem nova execução real Judge0 nem alteração/tela de exercícios no React nesta fatia.
  A regressão de execução usa HTTP simulado; não comprova isolamento do sandbox.

Evidências: [B07.json](evidencias/B07.json). Os commits anteriores são B06
`c383238` e F02 `20f8865`. B07 é registrada em commit local próprio, sem publicação remota ou nova
execução remota de CI. A interface docente foi entregue depois na F03, no
repositório `codelab-web`.

A próxima etapa é **B08 — casos públicos/ocultos e política textual de comparação**.
Os snapshots atuais incluem somente a bateria pública Q01; B08 ainda precisa
implementar visibilidade, comparador e projeções apropriadas. Atividades,
matrículas vinculadas a exercícios e tentativas educacionais continuam posteriores.

Referências: [transações Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions)
e [bloqueios PostgreSQL 16](https://www.postgresql.org/docs/16/explicit-locking.html).
