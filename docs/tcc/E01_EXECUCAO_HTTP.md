# E01 — execução de prática via NestJS e Judge0

Entrega local de 7 de novembro de 2026. O usuário pediu antecipar a rota de
envio de código e continuar autenticação depois. B05 não foi implementada;
filas/worker próprios continuam adiados. A primeira linguagem permanece Python 3.

## Contrato entregue

- **POST `/api/executions`**: `sourceCode` obrigatório, `stdin` e `expectedOutput`
  opcionais, conforme o [guia de uso](../../README.md#enviar-código-ao-judge0-pelo-nestjs--e01).
  `language` opcional aceita apenas `python3`.
  HTTP 202 cria o registro da solicitação e informa seu estado; não significa
  que o programa já foi executado ou aceito pelo executor.
- **GET `/api/executions/:id`**: UUID público próprio; não aceita token do Judge0.
  Devolve estado e resultado selecionado: status técnico, stdout, stderr,
  compileOutput, time, memory e indicação de truncamento. Não devolve código,
  entrada/esperado armazenados, token, mensagem interna ou serializer completo.
- Dados inválidos/campos extras → 400; ID inexistente → 404; executor/banco
  indisponível ou consulta inválida → 503 sanitizado. Consultas não reenviam código.
- A rota é de prática local sem autenticação, turmas, notas ou testes ocultos.
  Resultado Accepted com esperado omitido indica execução sem erro.

## Implementação

Controller/DTO e serviço em `modules/executions`; `Judge0Port` conecta o adapter
HTTP via DI. O backend só transporta código ao Judge0; não o executa no Node.
Nenhum pacote adicional foi necessário. Migração aditiva `CodeExecution` guarda
código/entrada, linguagem, estado, token privado e resultado da prática.

Python 3 é descoberto via `/languages`, sem assumir ID 71. Envio único por
`/submissions?base64_encoded=true&wait=false`, com UTF-8/Base64 explícitos,
preservando a diferença entre esperado omitido e string vazia. Consulta usa
campos fixos. Erros do programa 4–12/14 preservam seu veredito; 13/desconhecido
viram erro operacional sem resultado aceito. Resposta inválida não vira acerto.

Limites definidos no servidor: CPU 2 s, parede 5 s, memória 128000 KB, arquivo
1024 KB, até 20 processos/threads, uma execução e rede desabilitada. Cada chamada
HTTP tem prazo de 5 s; resposta do motor limitada a 2 MiB. Campos de saída da
projeção limitados a 65536 unidades de string, com `outputTruncated` explícito.
Não encaminhar opções de sandbox enviadas pelo cliente.

O PostgreSQL registra antes do POST. Resposta com token válido → QUEUED;
rejeição HTTP conhecida → REJECTED; falha/5xx/token ausente após envio →
DISPATCH_UNCERTAIN. Não há retry de POST. Se o processo cair durante despacho,
um registro DISPATCHING antigo é marcado incerto na consulta. Se a persistência
falhar após envio, a resposta informa o identificador conhecido para consulta.
Isso não promete atomicidade SQL/HTTP ou entrega exatamente uma vez.

GET consulta somente tokens já salvos. Respostas RUNNING não substituem um
resultado já concluído; transições condicionais no banco lidam com GETs
concorrentes. Resultado terminal é servido do banco, inclusive após reinício.
Fechar a página pausa a consolidação no NestJS, mas não a execução já aceita
pelo Judge0. O cliente deve consultar com espera/prazo, sem polling infinito.

## Configuração Docker

`infra/compose.judge0.yml` conecta somente a API à rede existente do Judge0,
por HTTP; bancos/Redis não são compartilhados. `scripts/api` inclui o override
quando encontra `${CODELAB_JUDGE0_NETWORK:-tcc-judge0_default}`. O servidor padrão
é `http://tcc-judge0-server-1:2358`. O alias educacional `codelab-db` evita colisão
com o serviço `db` do outro projeto. Volumes/histórico do executor preservados.

Para outro endereço, `CODELAB_JUDGE0_URL` configura o Compose. Para executor
protegido, usar `CODELAB_JUDGE0_AUTH_TOKEN` e, se necessário,
`CODELAB_JUDGE0_AUTH_HEADER`, com valor privado em `.local/nest-api.env`.
No processo Node as variáveis correspondem a `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN`
e `JUDGE0_AUTH_HEADER`. O header padrão é `X-Auth-Token`.

Somente configuração validada é consumida. URL aceita HTTP/HTTPS, sem credenciais,
query, fragmento ou caminho. Testes usam `TEST_JUDGE0_URL` de loopback/servidor
descartável, sem herdar URL ou autenticação do executor de desenvolvimento.
A aplicação inicia sem executor configurado, mantendo cadastro/health disponíveis.

## Evidência observada

| Escopo | Resultado |
| --- | --- |
| Tipos/build | Aprovados no host e Docker |
| Testes rápidos | **105 aprovados**, inclusive adapter com HTTP local simulado, validação, timeout, Base64/UTF-8 e regressões anteriores |
| Integração PostgreSQL | **27 aprovados**, com HTTP Judge0 simulado e banco descartável; tokens privados, recuperação de leitura, despacho incerto, GETs concorrentes e reinício da aplicação |
| Execução real via NestJS | **6 aprovadas**: hello, stdin UTF-8, resposta incorreta, NZEC, stdout vazio e CPU; nenhum token exposto |
| Reinício real do container API | Resultado hello recuperado do PostgreSQL com mesmo ID/saída |
| Convivência | API e banco próprios saudáveis; serviços/volumes Judge0 e Rails anteriores preservados |

Os seis exemplos reais são sintéticos e ficaram como execuções de prática no
banco local. Os testes com mocks não são apresentados como prova de execução
real ou isolamento. Este relatório não declara B10–B13 educacionais completas:
lotes, atividade/aluno, versões e bateria oculta ainda faltam. Não houve commit,
remoto, publicação ou execução remota de CI.

Fontes: [API oficial Judge0](https://ce.judge0.com/), contrato do fork local
`submissions_controller.rb` e sua enumeração de status. Próxima tarefa: **B05**.
