# B04 — usuários e credenciais

Entrega local de 7 de novembro de 2026, no repositório independente `codelab-api`.
B03 continua adiada: não foram adicionadas filas, Redis ou worker próprios.

## Comportamento entregue

- `User` com UUID, nome, e-mail único/normalizado, hash de senha, papel e datas.
  Migração aditiva `20261107000200_users`, sem reset de banco.
- `POST /api/users` recebe somente `name`, `email` e `password`; cria aluno e
  retorna 201 com `id`, `name`, `email`, `role` e `createdAt`. Campos extras são
  rejeitados. Não inicia sessão e não oferece listagem pública.
- DTO compartilhado com a CLI: nome 2–120, e-mail válido até 254 e senha 12–128
  caracteres não composta somente de espaços. Nome/e-mail são aparados; e-mail
  vai para minúsculas. Senha preserva espaços e Unicode.
- Unicidade no PostgreSQL resolve cadastros concorrentes; e-mail duplicado
  retorna 409. Constraint também impede armazenamento de e-mail não normalizado.
- `./scripts/api create-teacher` cria professor localmente, com senha oculta e
  confirmação. Aceita JSON por stdin para automação; não recebe senha em argumentos.
  E-mail existente causa falha sem promover usuário ou alterar suas credenciais.
- Respostas e saída da CLI selecionam somente campos públicos. Falha de banco
  retorna 503 genérico sem URL, SQL, senha ou hash bruto.

## Arquitetura e hash

Módulo `Users`, controller HTTP pequeno, serviço de cadastro e provider
`PasswordService` com DI. A CLI usa application context Nest sem abrir listener
HTTP. Não foram criadas interfaces/repositories genéricos para este CRUD.

Scrypt assíncrono de `node:crypto`, `N=131072`, `r=8`, `p=1`, salt de 16 bytes
aleatórios e chave de 64 bytes. O formato armazenado identifica versão/parâmetros;
a verificação aceita somente parâmetros conhecidos e usa `timingSafeEqual`.
Sem pacote nativo adicional ou implementação própria do algoritmo. Escolha
apoiada na [documentação Node 24](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback)
e na [orientação de armazenamento de senhas OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt).

## Verificações executadas

| Verificação | Resultado |
| --- | --- |
| Tipos/build | Aprovados no host e no build Docker |
| Testes rápidos | **58 aprovados**, incluindo 32 anteriores, scrypt real e validação HTTP com serviço simulado |
| PostgreSQL descartável | **14 aprovados**: 6 da fundação e 8 de usuários, com HTTP/Prisma/CLI reais |
| Concorrência/unicidade | Mesmo e-mail com capitalização diferente: uma criação, um 409 e um registro |
| Privilégios | Cadastro não aceita papel/hash fornecidos; CLI não promove nem sobrescreve aluno existente |
| Credenciais/projeção | Hash persistido verifica a senha; nenhuma resposta/saída contém senha ou hash; falhas de conexão sanitizadas |
| CLI interativa | Verificação em pseudoterminal confirmou ausência de eco nas duas senhas e validação de e-mail antes da gravação |
| API publicada | Migração aplicada; readiness 200; tentativa de atribuir `TEACHER` via cadastro retornou 400 |
| Comando no container | Entrada inválida recusada, exit code não zero e nenhum vazamento de senha |
| Dados de desenvolvimento | Nenhuma conta de demonstração criada; testes de criação usam somente PostgreSQL descartável |

Os testes não comprovam autenticação ou autorização por turma, que ainda não
existem. Sessões, login/logout, CSRF e limitação de login pertencem à B05.
Não houve commit, remoto, publicação ou execução remota de CI.

## Testar manualmente

Seguir [cadastro de alunos/professores no README](../../README.md#cadastro-de-alunos-e-professores--b04).
Para validar o conjunto:

```bash
./scripts/api test
./scripts/api test-db
```

Próxima tarefa: **B05 — login, sessões e autorização**, conforme a [lista ativa](BACKEND_NESTJS_TAREFAS.md).
