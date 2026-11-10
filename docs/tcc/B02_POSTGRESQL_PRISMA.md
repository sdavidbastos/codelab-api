# B02 — PostgreSQL, Prisma e separação dos repositórios

Entrega local de 7 de novembro de 2026. Durante a B02, o usuário pediu um
repositório para Judge0 e outro para NestJS, e confirmou criação **somente local**.

## Entrega

`codelab-api/` é agora um Git independente em branch `main`, sem remoto ou
commit inicial. Código NestJS em `src/`, com lockfile, Docker, CI, skills e
documentação próprios. A configuração de workspaces e as pastas da API foram
retiradas do fork Judge0. Seu histórico/remoto e alterações anteriores foram
preservados; há snapshot privado dos arquivos antes da separação. A cópia Rails
anterior permanece recuperável. O React não foi implementado nem realocado.

Prisma/client/adapter-pg **7.10.1**, `pg` **8.23.1** e PostgreSQL **16.15**,
com imagem fixada por digest. O serviço `db` pertence ao projeto `tcc-nest-api`,
sem porta publicada, usando volume próprio e banco `codelab_nest`.
O papel `codelab_api` não é superuser nem pode criar bancos/papéis. A API não
recebe a senha administrativa e não consulta o banco do executor/Rails.

A primeira migração prepara/restringe o schema `public`, sem tabelas de
domínio antecipadas. `_prisma_migrations` registra sua aplicação. O client
gerado é ignorado pelo Git e compilado no build. `PrismaService` mantém
client/pool por processo, limita conexões e prazos e desconecta no shutdown.

`GET /api/health` mantém a liveness. `GET /api/health/ready` executa `SELECT 1`
e retorna 200 ou 503 sanitizado, sem SQL, URL ou erro bruto. O endpoint verifica
conectividade, não a disponibilidade de Judge0/Redis. O Compose aguarda banco
saudável e `migrate deploy` bem-sucedido antes de iniciar a API.

## Verificação executada

| Verificação | Resultado |
| --- | --- |
| Tipos/build/schema Prisma | Aprovados; build Docker inclui geração explícita do client |
| Testes rápidos | **32 aprovados**, no host e no container sem rede externa; provider de banco simulado nos testes HTTP rápidos |
| Integração Prisma/PostgreSQL | **6 aprovados** em projeto/credenciais próprios e banco tmpfs; migração aplicada duas vezes, papel/banco corretos, rollback, UTF-8 persistido após reabrir a aplicação, readiness real e falha real de conexão sanitizada |
| Isolamento dos testes | `TEST_DATABASE_URL` obrigatória, sem herdar `DATABASE_URL`; exige host `db-test`, papel `codelab_test` e banco `codelab_nest_test`; rejeita parâmetros extras |
| Parada real do banco da API | Readiness → 503 e liveness → 200; após retomada do mesmo volume, readiness → 200 e mesmos identificadores/checksums de migração |
| Inicialização real | API e banco saudáveis em Docker; `db-status` informou schema atualizado |
| Runtime/configuração | Usuário `node`, sem fontes/testes/Git/configuração privada na imagem; credenciais em arquivo ignorado com permissão 600 |
| Regressões do fork após extração | **17 testes Ruby / 68 asserções e 15 testes Playwright aprovados**; estes pertencem ao executor/protótipo |
| Limpeza | Projeto de integração e banco tmpfs removidos; volumes existentes preservados |

A tabela de prova usada pela integração existe somente no banco descartável,
é removida ao final e não integra o schema de domínio. Não foram executadas
soluções de alunos nesta etapa. A CI foi configurada localmente, sem execução
remota. Nenhum repositório foi publicado e nenhum commit foi criado.

## Operação e próxima tarefa

Comandos atuais no [README](../../README.md). `./scripts/api up` gera a
configuração privada uma única vez e aplica somente migrações versionadas.
Não usa `reset` ou `db push`. Se o volume já existe sem o arquivo de configuração,
é preciso restaurar suas credenciais.

**Próxima: B03 — Redis/BullMQ e worker**, conforme a [lista ativa](BACKEND_NESTJS_TAREFAS.md).
