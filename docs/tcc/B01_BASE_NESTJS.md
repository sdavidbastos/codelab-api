> Histórico: B01 foi criada originalmente em workspace. Após solicitação do usuário, a API foi extraída para o repositório local independente `codelab-api`. Os caminhos e comandos atuais estão no [README](../../README.md).

# B01 — base executável NestJS

Entrega local de 7 de novembro de 2026. A sequência autorizada está em
[tarefas do backend](BACKEND_NESTJS_TAREFAS.md). B01 conclui a primeira fatia da
R02; banco, fila e interface ainda não satisfazem o aceite completo da transição.

## Comportamento entregue

- `apps/api` executa NestJS 12.4.0 com TypeScript 5.9.3 e ES Modules; imagem
  Node 24.22.2 fixada por digest. Um lockfile/workspace na raiz, sem Git aninhado.
- Módulo de saúde com controller pequeno, serviço injetável, prefixo `/api`
  e validação global de DTOs que rejeita campos extras.
- Configuração centralizada de ambiente/host/porta; valores inválidos impedem
  inicialização sem repetir o valor recebido na mensagem de erro.
- Dockerfile separado com build, testes e runtime como usuário `node`;
  Compose próprio `tcc-nest-api`, publicado em `127.0.0.1:3001`.
- Comandos `./scripts/api up|test|logs|ps|stop` e job próprio de CI.

```bash
./scripts/api up
curl http://localhost:3001/api/health
# {"status":"ok","service":"codelab-api"}
./scripts/api test
```

O endpoint é liveness do processo. Não consulta PostgreSQL, Redis ou Judge0.
Não existem usuários, sessões ou envios educacionais nesta entrega. O React
permanece pendente. O [guia da API](../../README.md) explica edição,
configuração e execução sem Docker.

## Verificações executadas

| Verificação | Resultado observado |
| --- | --- |
| Workspace e lockfile | Três pacotes privados reconhecidos; sem Git/lockfile aninhados |
| TypeScript e build | Aprovados no host e durante build Docker |
| Jest/Supertest | Duas suítes, 18 testes aprovados no host e no container sem rede externa |
| HTTP real | `GET /api/health` → 200 com JSON esperado; rota exclusiva de testes → 404 |
| Configuração inválida | Container não inicia com `API_PORT` inválida; mensagem identifica a chave sem expor seu valor |
| Encerramento/reinício | Stop encerrou com 143 (SIGTERM), sem SIGKILL; API voltou saudável após start |
| Runtime Docker | Sem configuração privada, Git, código Ruby do motor ou módulo de testes |
| Regressão do protótipo | 15 testes Playwright aprovados com Judge0 simulado |
| Contexto real do build do executor | Exportação `FROM scratch / COPY .` confirmou exclusão de `apps`, `packages`, `infra`, `.agents`, `.git`, `.local`, dependências e `judge0.conf`; código Ruby do motor presente |
| Convivência | Sete containers anteriores de Judge0/Rails continuaram em execução; seus volumes não foram removidos |

Os testes Nest não executam soluções de alunos nem comprovam isolamento do
sandbox. A CI foi configurada, mas não executada remotamente nesta entrega.
Não houve commit ou push.

## Próxima tarefa

**B02 — PostgreSQL e Prisma**: fixar versões, criar banco/usuário próprios,
introduzir migração e provider, testar persistência em banco descartável e
implementar readiness real. Usuários e autenticação permanecem B04/B05.
