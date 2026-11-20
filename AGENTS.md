# TCC — backend educacional NestJS

- Este é um repositório Git próprio, `codelab-api`. O executor fica em `../judge0`, com histórico, dependências e dados independentes. Não recriar monorepo, Git aninhado ou imports de fontes entre checkouts.
- Ler `docs/tcc/ARQUITETURA.md`, `docs/tcc/BACKEND_NESTJS_TAREFAS.md` e as skills locais `tcc-backend-nestjs` e `tcc-plataforma-typescript`, incluindo as referências pertinentes.
- NestJS/TypeScript é o backend educacional. Código em `src/`, Prisma em `prisma/`, Docker/CI/lockfile próprios. React de prática foi entregue na F01, em `../codelab-web`. O usuário priorizou a interface antes de retomar autenticação.
- Trabalhar uma tarefa por vez: B01/B02/B04/B05/B06/B07/B08/B09/B10 entregues e verificadas. B03 (Redis/BullMQ/worker) adiada pelo usuário; próxima: B11, tentativas e rodadas. Não reintroduzir filas como pré-requisito.
- Por solicitação posterior do usuário, E01 antecipou `POST /api/executions` e `GET /api/executions/:id` antes da autenticação. São rotas de prática local Python 3, sem aluno/atividade/casos ocultos. E01 e B05–B10 foram entregues; seguir B11. Não declarar B11–B13 completas pela prática E01 ou pelo transporte B10.
- Monólito modular por funcionalidade; controllers pequenos, DI, validação runtime e camadas/portas quando houver regra ou fronteira que as justifique.
- PostgreSQL educacional é próprio. O MVP usa envio e consulta HTTP diretos ao Judge0, sem Redis/BullMQ/worker próprios. As filas internas do executor permanecem. Nunca executar soluções de alunos no Node nem consultar as tabelas do motor.
- Configuração privada em `.local/` e variáveis de ambiente; não imprimir credenciais, código de alunos, casos ocultos, gabaritos ou tokens internos.
- Em testes, usar exclusivamente `TEST_DATABASE_URL` no host/usuário/banco descartáveis previstos. Nunca herdar `DATABASE_URL` nem fazer reset no banco de desenvolvimento.
- Preservar identidade/autorização no servidor, versões/tentativas imutáveis, idempotência e falhas operacionais sem percentual final artificial. Regras pedagógicas da T05 permanecem vigentes.
- Manter o repositório apenas local, conforme pedido do usuário. Não criar remoto nem publicar sem nova instrução.

- B05: sessões PostgreSQL revogáveis, cookie HttpOnly, CSRF e limites persistidos. Q01 exige professor e autoria derivada da sessão em todas as operações/listas. Questões legadas sem autor permanecem preservadas e inacessíveis até atribuição administrativa explícita. E01/F01 mantêm prática anônima; login visual React não faz parte da B05.

- B06: turmas docentes e matrículas manuais por e-mail de aluno existente. Professor administra só as próprias; aluno consulta só matrículas ativas e não acessa participantes. Vínculo único, revogação sem exclusão e reativação do mesmo ID. F02 já integra login/turmas/matrículas no React. F03 integra autoria de exercícios e histórico de versões B07 no React. Cadastro visual de alunos continua pendente.

- B07 entregue: Question mantém o editor; QuestionVersion/QuestionVersionTestCase são snapshots numerados de conteúdo, limites e casos públicos. Abrir rascunho explicitamente antes de revisar; nunca alterar/excluir snapshots pela API nem referenciar o editor mutável como versão em atividades. Publicações Q01 anteriores viraram versão 1; autor nulo foi preservado. B08 acrescenta visibilidade, política de comparação e prévia segura.

- B08 entregue na API: casos PUBLIC/HIDDEN e comparisonPolicy `judge0_text_rstrip_v1` em rascunho/snapshot. Publicação exige ao menos um caso público, até 20 no total e entradas distintas; alteração de bateria oculta exige visibilidade explícita. Prévia `/api/questions/:id/versions/:versionNumber/preview` pertence somente ao professor autor; acesso discente passa pelas atividades B09 com matrícula ativa. Respostas Questions são no-store. Não ligar casos ocultos à prática anônima E01. Consultar `docs/tcc/B08_CASOS_COMPARACAO.md`; F04 já integra os controles React de visibilidade/prévia.

- B09 entregue na API: atividades fixam Classroom + QuestionVersion do mesmo professor, começam DRAFT, abrem/encerram manualmente e CLOSED é terminal. Aluno matriculado ativo consulta só OPEN/CLOSED, com projeção pública B08. Open/close idempotentes sob bloqueio; sem edição/exclusão ou tentativas/envios nesta fatia. Detalhes em `docs/tcc/B09_ATIVIDADES.md`. F05 integra atividades no React (commit `59c063d`); B11 é a próxima API.

- Usar Conventional Commits com mensagens de commit em inglês, conforme preferência do usuário; preservar o histórico existente.

- B10 entregue: `Judge0Module` exporta `Judge0Port` com metadados, envio/consulta unitários e em lote (1–20). Despacho preserva correlação por posição só com cardinalidade completa; consulta associa por token. Resultados parciais independentes são preservados; duplicações/ausências não transferem resultados. `unavailable` é consulta sem confirmação, nunca autorização para novo POST. `uncertain` é aceitação desconhecida. Sem retry/fallback de escrita ou polling interno.
- B10 aceita somente limites seguros da versão (CPU/parede/memória); E01 conserva padrões. `ExecutionResult` é interno: ocultos precisam de projeção própria em B11–B13, incluindo stdout/stderr/compilação, que podem conter entrada privada. `scripts/test-judge0-real` é opt-in, cria somente execuções sintéticas no motor existente e não herda banco/contas/.local. Detalhes e verificação em `docs/tcc/B10_ADAPTER_JUDGE0.md`.
