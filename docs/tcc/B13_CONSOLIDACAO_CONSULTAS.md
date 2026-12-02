# B13 — consolidação, feedback e consultas

Entrega de 2 de dezembro de 2026. Implementa o domínio de consolidação T15,
resultados/histórico T16 e consultas docentes T17 no NestJS, segundo a
[T05](../../../judge0/docs/tcc/T05_PROTOCOLO_AVALIACAO.md). A interface React e a
validação completa API/navegador/motor continuam em suas etapas próprias.

## Consolidação determinística

`attempt-consolidation.ts` recebe o manifesto de IDs da versão publicada,
estados/vereditos persistidos e instante de observação explícito. Não lê relógio
internamente, não chama Judge0, não altera registros e não usa o editor mutável.
Cada caso esperado tem o mesmo peso. Os contadores são `expected`, `accepted`,
`failed`, `pending` e `operational`.

- Status 3 é aceito; 4 é resposta incorreta; 5 é limite de tempo; 6–12/14 são
  erro de compilação/execução/formato. Não se inventa categoria de memória.
- PREPARED/DISPATCHING recente/QUEUED/RUNNING são pendentes. Rejeição, envio
  incerto, erro operacional, status desconhecido ou resultado ausente são
  operacionais. DISPATCHING sem confirmação há mais de 30 s é classificado como
  operacional na observação, sem precisar alterar o estado persistido.
- O manifesto nunca é reduzido: reserva ausente conta como operacional. Manifesto
  vazio, duplicado, maior que 20 ou com registro de caso estranho fica incompleto.
- `percentage = 100 * accepted / expected` somente com todos os casos terminais
  conhecidos e nenhuma ocorrência operacional. A exibição arredonda a duas casas;
  os contadores preservam a fração exata. Nas demais situações, `percentage` e
  `allAccepted` são null. Denominador zero não produz 0%/100%.

O estado consolidado é COMPLETE/PENDING/INCOMPLETE. A categoria exclusiva segue
a prioridade T05: OPERATIONAL → PROCESSING → PROGRAM_ERROR → TIME_LIMIT →
WRONG_ANSWER → ACCEPTED. Uma falha operacional prevalece mesmo se também houver
processamento ou erros de programa. Casos parcialmente aceitos não tornam o
percentual parcial um resultado final. Aprovação em testes indica somente
correção funcional nas entradas avaliadas, sem nota oficial ou inferência de
aprendizagem/autoria.

A consolidação é derivada em consultas, sem tabela/cache redundante ou worker.
Os resultados técnicos persistidos B12 são a fonte de verdade. Repetir uma
consulta não cria tentativa, rodada, resultado ou chamada ao executor. Para
atualizar os resultados técnicos, o cliente continua usando o GET B12
`/api/attempts/:id/evaluation`; depois consulta o detalhe B13.

## Contrato HTTP

Todas as rotas exigem sessão B05, são GET e usam no-store. IDs UUID, paginação
1–1000000/tamanho 1–50, rodada positiva até Int32 e filtros são validados em
runtime. Campos extras, `fields=*`, `includeHidden`, ordenação por melhor ou
instante histórico arbitrário são rejeitados. Nenhum ID recebido concede acesso.

| Rota | Acesso e conteúdo |
| --- | --- |
| `GET /api/attempts/:id/results` | Aluno proprietário com matrícula ativa ou professor da turma; rodada de maior número, código, versão fixa, consolidação e feedback |
| `GET /api/attempts/:id/runs/:runNumber/results` | Mesma política, rodada histórica explícita; rodada inexistente retorna 404 |
| `GET /api/activities/:activityId/attempts` | STUDENT, matrícula ativa em atividade OPEN/CLOSED; histórico próprio paginado, mais recente primeiro e latestAttemptId global da lista |
| `GET /api/classrooms/:classroomId/attempts` | TEACHER responsável; histórico paginado com activityId, studentId e attemptId opcionais |
| `GET /api/activities/:activityId/progress` | TEACHER responsável; universo atual, última tentativa elegível por aluno, indicadores e participantes paginados; filtros studentId e category opcionais |

Detalhe não recebe query capaz de ampliar projeções. Colega matriculado não
consulta código/resultados do outro. Professor de outra turma não consulta por
UUID nem por filtros. Revogação retira acesso do aluno inclusive ao histórico;
reativação restaura os mesmos registros. Professor responsável conserva acesso
ao histórico revogado. Não há edição, exclusão, ranking ou comando público de
reavaliação nesta fatia.

Históricos ordenam por createdAt DESC/id DESC e identificam a rodada vigente.
A lista não inclui código ou diagnósticos; o detalhe autorizado permite recuperar
o código. A última tentativa é a visão padrão, sem substituição pela melhor.
Uma rodada nova ainda pendente prevalece sobre a anterior concluída, que
continua consultável pelo número explícito. Criação de reavaliação é apenas
fixture de persistência nos testes, não funcionalidade pública entregue.

## Projeções e feedback

O aluno recebe contagens agregadas de toda a bateria (necessárias para p/n) e
somente linhas de casos PUBLIC. Não recebe IDs, valores, posições ou diagnósticos
de casos HIDDEN. Os exemplos públicos são renumerados sem lacunas.
A prévia B08 mantém seu contrato público próprio, sem acrescentar contagens.

O professor responsável só recebe valores/diagnósticos HIDDEN no detalhe se
**também for o autor** do exercício. Se a autoria não coincidir, o detalhe usa
somente feedback público; ser autor sem ser responsável pela turma não concede
acesso à tentativa. Tokens nunca são expostos, inclusive ao professor.

Resumos/históricos/progresso selecionam apenas IDs/estados e extraem o ID do
veredito do JSON no PostgreSQL; não carregam saídas privadas. O detalhe filtra
PUBLIC no banco para o aluno e para docente sem autoria. A projeção enumera
campos permitidos e descarta descrições arbitrárias/atributos extras do motor.
Mesmo um programa que imprime a entrada oculta em stdout, stderr e compilação
não revela esses dados pela projeção discente.

O feedback público inclui entrada, esperado, explicação, categoria/veredito,
saídas e recursos autorizados do caso público. Texto é limitado a 65536 unidades,
com truncamento explícito; valores malformados são omitidos. Mensagens gerais
separam processamento, serviço incompleto, programa, tempo e saída incorreta,
com próximos passos baseados no contrato público, sem revelar requisitos ou
valores ocultos. Dados desconhecidos não são transformados em resposta errada.

## Universo, janela e indicadores docentes

O relatório expõe `observedAt`, activityId/questionVersionId, `acceptanceWindow`,
regra/tamanho do universo e filtros. O universo E é a matrícula **ativa no
snapshot atual**. `studentId`, se informado, restringe esse universo. Alterar
matrículas pode alterar N; isso não representa mudança de aprendizagem.

São elegíveis tentativas B11 registradas entre abertura e min(encerramento,
observação), inclusive limites. DRAFT não possui janela de aceitação. Prática
anônima E01 fica fora. Uma tentativa registrada READY já representa envio aceito
B11 e fica pendente até despacho/avaliação. Por aluno, escolhe-se a tentativa
mais recente elegível, usando sua rodada atual; não se recupera a melhor nem a
última concluída para esconder uma nova incompleta.

O relatório usa os resultados persistidos no instante atual, inclusive se
consultados depois do encerramento. Não reconstrói estados históricos em um T
arbitrário: não existe log temporal para essa promessa. Históricos gerais
preservam registros autorizados, inclusive os que uma fixture administrativa
coloque fora da janela; tais registros não entram nos indicadores.

Retorna contagens N/S/C/P/F/A e sem envio, categorias exclusivas e quatro razões
com numerador, denominador e percentual nullable: participação S/N, cobertura
C/S, aprovação entre avaliados A/C e aprovação entre participantes A/S.
Paginação e filtro de categoria afetam as linhas/total, **não os denominadores**
do universo declarado. Todos os itens sem envio aparecem com categoria
NO_SUBMISSION, contagem de tentativas 0 e latestAttempt null.

Consultas usam RepeatableRead para itens, totais, manifesto, resultados e
indicadores do mesmo snapshot. A visão docente agrega metadados da população
atual para calcular as categorias antes de paginar, sem carregar código/saídas;
o custo depende do tamanho da turma. Não há exportação ou cache de relatórios.

## Ajuste do instante de aceitação

B11 passou a gravar createdAt explicitamente **depois** de adquirir os bloqueios
e validar atividade/matrícula, limitado inferiormente pela abertura. O padrão
PostgreSQL now() representa início da transação, que pode anteceder uma espera
por bloqueio/abertura. Usá-lo excluiria indevidamente uma aceitação válida da
janela T05. Teste concorrente espera a requisição bloquear na turma, muda a
abertura antes de liberar o bloqueio e verifica a aceitação dentro da janela.
Replays preservam a data original; dados anteriores não são alterados.

## Verificação e limites

- **513 testes rápidos em 19 suítes**, incluindo 68 novos B13, aprovados por
  `./scripts/api test`, com Prisma generate, typecheck e build em Docker.
- **212 integrações em 12 suítes**, incluindo 23 novas B13, aprovadas por
  `./scripts/api test-db`, com PostgreSQL descartável, sessões reais e migrações
  reaplicadas (segunda passagem sem pendências). A stack temporária foi removida.
- Há fluxo B12 → B13 com o adapter HTTP real e servidor Judge0 **simulado**;
  os demais cenários B13 semeiam resultados sintéticos persistidos. Não houve
  execução nova no Judge0 real, alteração do frontend ou mudança do sandbox.
- O exemplo T05 N=8/S=6/C=4/P=1/F=1/A=2 é reproduzido em teste determinístico.
  Casos terminais, falhas parciais, denominador vazio/ausente, acesso cruzado,
  autoria, revogação/reativação, versão fixa, rodada histórica, janela,
  indicadores filtrados e reinício foram verificados.

Não há migração nova ou mudança de dependências. Banco/configuração/volumes de
desenvolvimento e serviços parados foram preservados. Evidência atual:
[B13.json](evidencias/B13.json). Testes técnicos não comprovam aprendizagem.

Referências técnicas consultadas: [transações Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions)
e [consultas SQL parametrizadas Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries).

Próxima tarefa: **B14 — contrato público e integração de backend**, mantendo
as telas React e a validação completa de experiência em suas etapas próprias.
