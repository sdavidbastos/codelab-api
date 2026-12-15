# B15 — CI e operação

Entrega de 15 de dezembro de 2026, parte de backend de R04/T04/T22. Não muda
rotas, contrato (continua 0.3.0), schema ou migrações. Torna reproduzíveis a CI,
a configuração e a recuperação da API, e documenta a operação. A retirada formal
do Rails **não** foi feita: depende da validação da substituição (ver
[Rails](#rails)).

## Revisão da entrega anterior (R3)

A R3 está correta no que entregou (lint, formato, máquina de estados, status num
lugar). A revisão encontrou desvios na parte operacional, corrigidos aqui:

- **Dois caminhos de CI.** O workflow usava Node no host (`setup-node`, `npm ci`,
  `db:generate`), enquanto o uso local roda tudo em Docker. Os dois podiam
  divergir, por exemplo com um `src/generated` antigo no host. Agora o workflow
  chama `./scripts/ci`, o mesmo comando local.
- **`.env.example` atrasado.** Faltavam `TRUST_PROXY_HOPS` (R1) e
  `EVALUATION_RECONCILER_MS` (R2). E o `.dockerignore` excluía o próprio
  exemplo, então nenhum teste podia conferi-lo. Agora um teste compara o
  exemplo com o código.
- **Backup citado, mas inexistente.** O README pedia para guardar a configuração
  "junto do backup do banco", sem comando de backup nem procedimento de
  restauração.
- **Primeira execução pegou um erro real.** Rodada numa cópia limpa, a CI acusou
  `fetch` como global indefinido para o ESLint nos scripts `.mjs`. A
  configuração passou a declará-lo, como já declarava `process` e `URL`.

## CI reproduzível

`./scripts/ci` (ou `./scripts/api ci`) executa tudo o que a CI executa. No host
bastam Bash, Docker com Compose v2 e OpenSSL; o Node roda dentro das imagens.

1. Sintaxe de todos os scripts shell (`bash -n`).
2. Imagem `test` sem rede: `npm run check` (tipos, ESLint, Prettier, build e
   testes rápidos), `contracts:check`, `contracts:verify` e `node --check` dos
   scripts `.mjs`.
3. `./scripts/test-api-db`: migrações e integração Prisma/HTTP em PostgreSQL
   tmpfs descartável.
4. `./scripts/test-recovery`: reconstrução e recuperação (abaixo).

`.github/workflows/tests.yml` só faz checkout e chama `./scripts/ci`. O
repositório continua sem remoto (pedido do usuário), então o workflow ainda não
rodou no GitHub. A evidência é a execução local a partir de uma **cópia limpa**:
só os arquivos versionados e os novos, sem `.local`, `node_modules`,
`src/generated` ou `dist`, como num clone novo.

Ficam fora da CI, por opção: `test-load` (cerca de um minuto, carga de 40
alunos), `test-judge0-real` e `test-backend-real` (exigem o Judge0 em execução e
criam execuções sintéticas reais).

## Configuração

São três camadas, cada uma com um exemplo conferido por teste:

| Camada | Onde | Quem lê |
| --- | --- | --- |
| Variáveis do processo da API | [`.env.example`](../../.env.example) | `validateEnvironment` (`src/config/environment.ts`) |
| Ajustes da stack Docker | [`infra/nest-api.env.example`](../../infra/nest-api.env.example), copiado para `.local/nest-api.env` | Docker Compose (`infra/compose.api.yml`, `infra/compose.judge0.yml`) |
| Seleção da stack | variáveis do shell (`./scripts/api help`) | `./scripts/api` |

- `./scripts/api init` (ou o primeiro `up`) cria `.local/nest-api.env` com modo
  600 e duas senhas aleatórias. Os demais ajustes são opcionais e o exemplo
  mostra os padrões: porta, nome das imagens, sessão, origens, proxies
  confiáveis, reconciliador e Judge0.
- Se o volume do banco existir sem a configuração, `init`/`up` recusam gerar
  senhas novas, porque o volume guarda as antigas.
- As variáveis do shell (`CODELAB_API_PROJECT`, `CODELAB_API_ENV_FILE`,
  `CODELAB_BACKUP_DIR`, `CODELAB_JUDGE0_NETWORK`) têm como padrão a stack de
  desenvolvimento. O teste de recuperação as usa para montar uma cópia isolada.
  `CODELAB_JUDGE0_NETWORK` vazio sobe a API sem o executor.
- `test/configuration.spec.ts` falha se `.env.example` não listar exatamente as
  variáveis que `validateEnvironment` lê, se o Compose passar à API uma variável
  que ela não lê, ou se `infra/nest-api.env.example` não documentar cada
  `CODELAB_*` dos arquivos Compose com o padrão em uso.
- Segredos não entram em imagem nem em Git: `.local/` e `.env*` (exceto o
  exemplo) estão no `.gitignore` e no `.dockerignore`.

## Backup e restauração

```bash
./scripts/api backup                    # .local/backups/codelab_nest-<UTC>.dump
./scripts/api backup /caminho/arquivo.dump
./scripts/api restore .local/backups/codelab_nest-<UTC>.dump   # pede confirmação
./scripts/api restore arquivo.dump --yes                         # automação
```

**Backup.** `pg_dump` em formato custom, feito dentro do contêiner do banco com
o papel da aplicação. Inclui todas as tabelas: contas com hash de senha,
sessões, limites, exercícios, versões, turmas, atividades, tentativas com o
código dos alunos, resultados e `_prisma_migrations`. **O arquivo é privado**:
é criado com modo 600 num diretório 700. O arquivo só aparece no destino depois
que `pg_restore --list` o lê; uma falha não deixa arquivo pela metade. O backup
não para a API.

**Restauração**, em ordem:

1. Confere que o arquivo é um dump legível. Se não for, recusa antes de tocar em
   qualquer coisa.
2. Para a API e grava um backup de segurança (`pre-restore-<UTC>.dump`). Assim,
   nenhuma escrita fica de fora.
3. Restaura num banco provisório (`codelab_nest_restore`), numa transação, com
   `--exit-on-error`. Se o dump estiver corrompido, o provisório é descartado, o
   banco atual fica intacto e a API volta.
4. Troca o banco pelo provisório e roda `up`. O `up` aplica as migrações
   pendentes, então um dump de uma entrega anterior chega à versão atual. Também
   confere os exercícios padrão (idempotente).

Os objetos restaurados passam a pertencer ao papel da instalação atual
(`--no-owner`). Por isso o dump não depende das senhas de quem o gerou. Depois
de perder **volume e configuração**, `restore` cria credenciais novas, um banco
vazio e restaura nele.

**Consistência com o Judge0.** O banco educacional guarda os tokens das
execuções; o banco do Judge0 é outro, operado no repositório `judge0`, e não
entra neste backup. Ao restaurar:

- Tentativas registradas depois do backup se perdem. A perda máxima é o
  intervalo entre backups.
- Rodadas que estavam em andamento no momento do backup voltam QUEUED/RUNNING
  com os tokens. Se o Judge0 ainda os tiver, o reconciliador conclui essas
  rodadas.
- Se o Judge0 também perdeu os dados, essas rodadas ficam em processamento. A
  regra da B12 vale aqui: nunca repetir POST automaticamente.

O token de acesso ao Judge0 (`CODELAB_JUDGE0_AUTH_TOKEN`) fica em
`.local/nest-api.env`, não no dump. Guarde uma cópia dele.

**Agendamento e rotação não são automáticos.** O operador roda `backup` (por
exemplo, antes de cada aula ou por cron) e apaga os antigos. Não há cópia fora
da máquina nem criptografia do arquivo além das permissões.

### Demonstração: `./scripts/test-recovery`

Monta uma cópia descartável com os mesmos comandos de `./scripts/api`: projeto
Compose, configuração, imagens e porta efêmera próprios, sem o executor. Não lê
`.local` nem toca na stack de desenvolvimento, no Judge0 ou no Rails.

1. `init` (configuração com modo 600) e `up`: build das imagens, migrações, API
   pronta e `db-status` em dia.
2. Professor sintético pelo CLI (recebe os seis exercícios padrão). Pela API
   HTTP: aluno, turma, matrícula, atividade aberta e uma tentativa registrada.
3. Impressão digital do banco: contagem e MD5 do conteúdo de cada tabela. Só
   números e hashes aparecem na saída.
4. `backup` (modo 600). `init` sem a configuração e com o volume presente é
   recusado.
5. Dois dumps danificados são recusados: um cortado no índice (antes de parar a
   API) e outro com o fim dos dados cortado (falha no banco provisório). Os
   dados ficam idênticos e a API responde.
6. Backup com a stack parada: só o banco sobe, a API continua parada.
7. Perda total: contêineres, volume e configuração.
8. `restore --yes` numa instalação nova, com senhas diferentes. As migrações
   ficam em dia e a impressão digital fica **idêntica** à de antes do backup.
9. Pela API: as sessões emitidas antes do backup ainda valem, o login funciona
   para as duas contas, a turma, a matrícula e a atividade continuam lá, a
   tentativa é a mesma, o replay do registro devolve a mesma tentativa, o
   progresso conta `notDispatched` e os exercícios padrão não duplicam.

## Operação do dia a dia

| Ação | Comando |
| --- | --- |
| Subir ou atualizar (build, migrações, API, exercícios padrão) | `./scripts/api up` |
| Estado, logs, migrações | `./scripts/api ps`, `logs`, `db-status` |
| Parar (preserva volumes, Judge0 e Rails) | `./scripts/api stop` |
| Professor | `./scripts/api create-teacher` |

**Atualizar a API:** `./scripts/api backup`, depois `./scripts/api up`. As
migrações só avançam (não há "down"). Para voltar atrás: voltar o checkout ao
commit anterior, rodar `up` e restaurar o backup feito antes da atualização.

**Saúde.** `/api/health` é a liveness do processo; `/api/health/ready` consulta
o PostgreSQL e responde 503 se ele não responder. O healthcheck do Compose usa
a readiness, e `up` espera por ela.

**Logs.** Uma linha JSON por evento:

- `request_failed` (5xx) e `request_limited` (429), com rota, status, classe e
  código;
- `reconciler_failed`, uma vez por passada, com `due`, `failed`, classe e
  código.

Nunca entram mensagens, código de alunos, casos ocultos, tokens ou credenciais.

**Rede.** A API publica só `127.0.0.1:3001` e o banco educacional não publica
porta. A API alcança o Judge0 pela rede Docker do executor quando ela existe;
caso contrário, as rotas de execução respondem 503.

**Retenção.**

- Sessões expiradas e janelas de limite vencidas são apagadas quando uma sessão
  nova é criada.
- Tentativas, rodadas e resultados são imutáveis por desenho e não expiram.
- As execuções da prática (`CodeExecution`) **crescem sem limite**. Definir um
  prazo de retenção é decisão pendente do usuário; nada foi apagado.
- Backups não são rotacionados.

**Versões fixadas.** Node 24 (`.node-version` e o digest da imagem no
`Dockerfile`), PostgreSQL 16 (digest no Compose) e dependências exatas no
`package-lock.json`. O contrato é `@codelab/api-contract` 0.3.0.

## Rails

**Atualização de 15/12/2026, depois da T21:** o Rails foi apagado a pedido do
usuário, sem backup novo: contêineres, volume `tcc-judge0_education-data`,
imagens `tcc-codelab:*` e pasta `codelab/`. Registro em
[RETIRADA_RAILS_MVP.md](RETIRADA_RAILS_MVP.md). O texto abaixo é o estado no
momento da B15.

Estado em 15/12/2026, na entrega da B15:

- A cópia Rails `codelab/` está preservada.
- Os contêineres `tcc-judge0-education-web`, `-worker` e `-db` estão parados
  desde a transição.
- O volume `tcc-judge0_education-data` está preservado.

O caminho normal não usa o Rails: `./scripts/api up` e a interface
`codelab-web` falam só com esta API, e ela fala com o Judge0 só por HTTP.

**A retirada formal não foi feita.** A B15 e o R04 a condicionam à validação da
substituição, que é o fluxo completo da T21: publicação, envio, resultado e
acompanhamento, pela interface. As telas React de envio e avaliação ainda não
existem, e os testes da API não bastam para declarar essa validação. Quando a
T21 for validada, a retirada passa a ser possível. O usuário decide se apaga o
código, os contêineres e o volume, depois de um backup do banco antigo.

## Verificação

| Verificação | Resultado |
| --- | --- |
| `./scripts/ci` a partir de cópia limpa | aprovado em 2 min 26 s: todas as etapas abaixo, sem `.local`, `node_modules` nem `src/generated` |
| `./scripts/api test` (inclui `configuration.spec.ts`) | **582/582**, 27 suítes; ESLint e Prettier limpos; contratos 0.3.0 e consumidor isolado aprovados |
| `./scripts/api test-db` | **236/236**, 13 suítes |
| `./scripts/test-recovery` | aprovado (cerca de 1 min): 16 tabelas e 117 linhas idênticas por hash após perda total; 2 dumps danificados recusados; backup com a stack parada |
| Stack de desenvolvimento | intocada (mesmos contêineres em execução; imagens `tcc-nest-api:local`/`:migrate` inalteradas) |

Evidências em [B15.json](evidencias/B15.json).

## Limitações

- O workflow não rodou num servidor de CI remoto, porque o repositório é só
  local.
- Backup sem agendamento, rotação, cópia externa ou criptografia; só o banco
  educacional. O Judge0 tem dados e operação próprios.
- A restauração exige parar a API por alguns segundos, na escala do TCC.
- O teste de recuperação não despacha ao Judge0: as tentativas ficam
  registradas, sem envio.
- O teste restaura um dump da mesma versão. O avanço das migrações depois de
  restaurar um dump antigo segue do desenho (`up` roda `migrate deploy`), mas não
  foi exercitado com um dump de outra entrega.
- A T22 completa depende da T21. Esta entrega cobre a parte do backend:
  reconstrução, recuperação, configuração, logs, retenção, rede e versões da
  API.
