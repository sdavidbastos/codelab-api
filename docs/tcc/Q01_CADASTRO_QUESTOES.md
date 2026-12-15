# Q01 — API de cadastro de questões

Entrega de 7 de novembro de 2026. O usuário pediu o local de preencher questões
e confirmou **somente API do backend**, sem implementar formulário React nesta
etapa. É uma antecipação do cadastro de conteúdo do MVP, não a conclusão das
etapas de autenticação, autoria por professor ou avaliação de atividades.

**Atualização B05 (10/11/2026):** todas as rotas abaixo agora exigem sessão de
professor e são restritas ao autor. Mutações exigem `X-CSRF-Token`; identidade
vem da sessão. Questões anteriores foram preservadas sem autor e exigem
atribuição administrativa explícita para voltar ao acesso docente. A descrição
da ausência de autenticação abaixo registra o recorte original da Q01.
Consulte o [contrato vigente de sessão/autoria](B05_SESSOES_AUTORIZACAO.md).

**Atualização B07 (14/11/2026):** publicação agora cria snapshots numerados;
POST `/:id/draft` permite revisar o mesmo exercício, preservando publicações
anteriores. DELETE só remove exercícios nunca publicados. Limites com unidades
explícitas são aceitos em criação/PATCH. O texto abaixo registra a entrega Q01;
o contrato atual está na [B07 — exercícios e versões](B07_EXERCICIOS_VERSOES.md).

## Rotas

| Método | Rota | Comportamento |
| --- | --- | --- |
| POST | `/api/questions` | Cria rascunho e casos em uma operação atômica; retorna 201 |
| GET | `/api/questions` | Lista resumos paginados, com busca e filtro de estado |
| GET | `/api/questions/:id` | Recupera conteúdo e casos públicos ordenados |
| PATCH | `/api/questions/:id` | Edita somente rascunho; casos fornecidos substituem a bateria inteira em transação |
| POST | `/api/questions/:id/publish` | Publica quando existe ao menos um caso; repetição não altera a publicação |
| DELETE | `/api/questions/:id` | Exclui somente rascunho, removendo seus casos; retorna 204 |

Use o [JSON de preenchimento](examples/question.json), também aceito como corpo
no Postman/Insomnia. Os comandos estão no [README](../../README.md#preencher-e-cadastrar-questões--q01).
Nenhuma chamada a Judge0 é necessária para cadastrar ou publicar conteúdo.

## Campos e regras

- `title`: obrigatório, 3–160 caracteres, sem controles; espaços nas extremidades
  são removidos. Títulos podem se repetir; o identificador é UUID.
- `statement`: obrigatório, 10–20000 caracteres, não composto somente de espaços.
  É texto; a API não interpreta HTML ou Markdown.
- `learningObjective`: opcional, até 2000 caracteres.
- `inputDescription`, `outputDescription` e `constraints`: opcionais, até 5000
  caracteres cada. Permitem explicitar o contrato, sem requisitos surpresa.
- `starterCode`: opcional, até 20000 caracteres. É um modelo inicial, não uma
  solução de referência privada; não é executado ou validado como programa nesta etapa.
- `language`: opcional, somente `python3`; definida como Python 3 pelo servidor.
- `testCases`: opcional no rascunho, até 20 itens, na ordem informada. Cada item
  tem `stdin` e `expectedOutput` obrigatórios como strings, até 10000 caracteres
  cada; `explanation` opcional, até 2000 caracteres.
- Entradas/esperados vazios e espaços são preservados. Null não substitui string
  vazia. Entradas exatamente duplicadas são rejeitadas para evitar casos repetidos
  ou gabaritos contraditórios; não há normalização silenciosa da entrada.
- O corpo JSON completo é limitado a 1 MB (`JSON_BODY_LIMIT`, mesmo valor do
  `client_max_body_size` do proxy web), o que cobre a maior questão válida pelos
  máximos individuais (~500 KB de texto) com folga para escape JSON e UTF-8.
  Acima disso a API responde 413 antes da validação.

Um rascunho pode não ter casos. Para publicar, precisa de pelo menos um.
Questão publicada não pode ser alterada/excluída por essas rotas. Não existe
publicação automática nem transição de volta a DRAFT. Atualizações parciais sem
`testCases` preservam os casos; `testCases: []` limpa apenas um rascunho.

Campos de identidade, estado, limites, datas, IDs e visibilidade oculta não são
aceitos na entrada. Todos os casos desta fase são públicos. Como a autenticação
foi adiada, não há simulação de identidade por `authorId` ou header de professor.
A API continua publicada apenas em localhost; autorização real será a B05 e as
políticas docentes das etapas seguintes.

## Arquitetura e consistência

Módulo `Questions`, DTOs validados com objetos aninhados, controller HTTP pequeno
e serviço Prisma. Sem repository genérico, fila, worker ou nova dependência.
Migração aditiva `20261107000400_questions` cria `Question`, `QuestionTestCase`
e `QuestionStatus`; não altera registros existentes de usuários ou execuções.

Criação aninhada é atômica. Edição trava/atualiza a linha pai DRAFT antes de
substituir casos na mesma transação. Publicação usa a mesma ordem de bloqueio,
impedindo que uma edição concorrente publique uma bateria vazia ou altere
conteúdo já publicado. Em falha intermediária, campos e casos anteriores são
preservados. Exclusão de rascunho remove casos via FK com cascade.

As projeções de saída são explícitas. Resumos não contêm enunciado ou dados
de casos; detalhe contém somente os campos do cadastro e casos públicos. Falha
de banco retorna 503 genérico, sem SQL/credenciais. ID inválido → 400, inexistente
→ 404, publicação vazia/alteração de publicado → 409. PATCH vazio → 400.

## Limites do recorte

Q01 é a primeira fatia das B07/B08. Não implementa autoria/permissão, versionamento
completo, casos ocultos, solução privada, turmas, atribuição de atividades,
tentativas ligadas à questão ou execução de toda a bateria. O congelamento após
publicação evita alterações silenciosas enquanto o versionamento completo está
pendente. Não representa nota, análise de aprendizagem ou uso com alunos reais.

O React não foi alterado. Seu catálogo de três exemplos continua local até uma
etapa própria de integração. O cadastro não modifica `/api/executions`.

## Verificação

- **133 testes rápidos aprovados**, incluindo validação de criação/edição,
  casos aninhados, limites, query, IDs e rejeição de campos internos/ocultos.
- **40 testes de integração aprovados** em PostgreSQL descartável, incluindo
  os 27 anteriores e 13 de questões. Criação, Unicode/vazios, edição, rejeição
  de duplicatas, rollback após falha real de gravação, publicação idempotente,
  corrida publicação/limpeza de casos, imutabilidade, paginação, cascade,
  persistência após reabrir a aplicação e falha de banco sanitizada.
- Tipos/build aprovados; integração não exige executor disponível.

Evidências da verificação local estão em [Q01.json](evidencias/Q01.json).
Não houve commit, publicação remota, coleta com participantes ou execução remota
da CI.

Atualização B08 (19/11/2026): a API agora aceita visibilidade PUBLIC/HIDDEN e
política de comparação versionada. As restrições acima sobre casos apenas
públicos descrevem a Q01 histórica. [Contrato atual B08](B08_CASOS_COMPARACAO.md).
