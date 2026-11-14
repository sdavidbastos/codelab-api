# B05 — sessões e autorização

Entrega de 10 de novembro de 2026, no backend `codelab-api`.

## Contrato HTTP

| Método | Rota | Resultado |
| --- | --- | --- |
| GET | `/api/auth/csrf` | Prepara sessão anônima ou recupera a existente; retorna `user`, `csrfToken`, `expiresAt` |
| POST | `/api/auth/login` | Valida e-mail/senha e substitui a sessão; retorna a identidade e o novo CSRF |
| GET | `/api/auth/me` | Retorna identidade/CSRF/expiração da sessão autenticada |
| POST | `/api/auth/logout` | Revoga a sessão no PostgreSQL e remove o cookie; 204 |

Login requer o cookie obtido pelo primeiro GET e `X-CSRF-Token`. O corpo aceita
somente `email` e `password`. E-mail é normalizado como no cadastro; a senha
preserva espaços/Unicode e aceita até 128 caracteres. Credenciais incorretas
retornam 401 com a mesma mensagem para conta inexistente e senha errada.
Conta inexistente também passa por uma derivação scrypt de custo fixo.
Cadastro `/api/users` continua criando somente alunos e não inicia sessão.
Professor continua sendo criado exclusivamente pela CLI administrativa da B04.

Sessão ausente, revogada, expirada ou anônima em rota autenticada → 401.
CSRF/origem inválida ou papel sem permissão → 403. Questão fora do escopo
ou inexistente → 404. Limite de tentativas → 429. Falha de persistência →
503 genérico, sem detalhes do banco ou credenciais.

## Sessão e CSRF

- Token opaco de 32 bytes aleatórios em cookie `codelab_session`, com
  `HttpOnly`, `SameSite=Lax`, `Path=/api`, expiração e sem atributo Domain.
- Banco guarda apenas SHA-256 do token. Cookies/identificadores brutos não
  aparecem no corpo JSON nem em logs. Cookies duplicados/malformados são rejeitados.
- Sessão anônima expira em 15 minutos. Sessão autenticada tem prazo absoluto de
  8 horas por padrão, sem extensão silenciosa em GET. Sessões são independentes
  por navegador e sobrevivem ao reinício da API; logout revoga apenas a atual.
- Login consome a sessão anterior e cria outra na mesma transação. Troca cookie
  e CSRF; dois logins concorrentes não podem consumir a mesma sessão. Se a
  gravação falhar, o consumo é revertido. Não há JWT nem token em localStorage.
- CSRF é HMAC-SHA-256 derivado do segredo da sessão com separação de propósito.
  É retornado em JSON e exigido no header `X-CSRF-Token`, com comparação de tempo
  constante, para login, logout e todas as mutações protegidas de questões.
  Obter o CSRF novamente preserva a sessão válida e sua expiração.
- Bootstrap e mutações protegidas rejeitam `Sec-Fetch-Site: cross-site` e
  `Origin` fora da lista configurada. Clientes sem Origin continuam exigindo
  cookie/CSRF nas mutações. Não há CORS com credenciais nem confiança em
  `X-Forwarded-Host`/`X-Forwarded-For`. Respostas de autenticação e rotas protegidas
  usam `Cache-Control: no-store`, inclusive erros.

## Limitação persistida, sem Redis

`AuthRateLimit` usa incremento atômico no PostgreSQL e janelas fixas de
15 minutos: até 5 tentativas por e-mail normalizado e 30 por IP de conexão,
incluindo logins bem-sucedidos. Bootstrap CSRF tem limite de 60 por IP na mesma
janela. Identidades das chaves são hashes; o contador não guarda e-mail ou IP
brutos. Trocar cookie, usar headers de encaminhamento ou reiniciar a API não
zera a janela. Ao emitir uma nova sessão anônima, registros expirados de sessões
e contadores são removidos; não há worker ou tarefa de fundo.

O endereço usado é o do socket. No proxy React local, usuários compartilham o
limite do endereço do proxy. Configurar proxies confiáveis e ajustar capacidade
para exposição pública é uma evolução de operação; esta etapa mantém a API local.
Janelas fixas permitem um novo conjunto de tentativas quando a janela vira.

## Política de questões

Todas as rotas `/api/questions` agora exigem sessão TEACHER. O backend grava
`authorId` a partir da sessão e aplica o vínculo em detalhe, edição, publicação,
exclusão, lista, busca, filtros e total paginado. Um docente não acessa questões
de outro, mesmo publicadas. Papel global sozinho não concede propriedade.
A identidade e o papel são consultados no servidor a cada requisição; não são
aceitos em corpo, query ou headers fornecidos pelo cliente.

A migração aditiva preserva as questões existentes com `authorId = NULL`.
Essas questões ficam fora das consultas e alterações docentes até atribuição
administrativa explícita de autoria no banco educacional. Nenhuma conta recebe
os registros antigos automaticamente. Não foi criado endpoint público para
reivindicar questões. IDs, conteúdo, casos e publicação anteriores são preservados.

Todos os casos de Q01 continuam exemplos públicos do conteúdo, sem visibilidade
oculta implementada. A autorização de autoria não entrega versionamento B07,
turmas/matrículas B06, atividades, entregas ou projeções de atividades para alunos.

## Usar no navegador ou cliente HTTP

Crie uma conta pela B04; para autoria, use `./scripts/api create-teacher`.
No frontend da mesma origem, com credenciais preenchidas em um formulário:

```ts
const initial = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
if (!initial.ok) throw new Error('Não foi possível iniciar a sessão.');
const { csrfToken } = await initial.json();
const login = await fetch('/api/auth/login', {
  method: 'POST',
  credentials: 'same-origin',
  headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) throw new Error('Falha no login.');
const session = await login.json();
// Use session.csrfToken, já renovado, nas próximas mutações.
```

Mantenha CSRF somente em memória e recupere por GET após reload. O navegador
cuida do cookie HttpOnly; não tente ler ou persistir o token de sessão em JS.
Em Postman/Insomnia, habilite o cookie jar: faça o GET inicial, copie o CSRF
para o header, envie o login e substitua o CSRF pelo valor retornado. Para logout,
envie POST com o cookie atual e o novo CSRF. Headers/cookies são privados.

## Configuração

| Variável da API | Padrão | Regra |
| --- | --- | --- |
| `SESSION_TTL_SECONDS` | `28800` | Inteiro de 60 a 604800 segundos |
| `SESSION_COOKIE_SECURE` | `false` em desenvolvimento/teste | Produção exige `true` |
| `AUTH_ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:5175,http://localhost:3001` localmente | Origens exatas separadas por vírgula; produção exige configuração explícita com HTTPS |

O Compose local aceita os equivalentes `CODELAB_SESSION_TTL_SECONDS`,
`CODELAB_SESSION_COOKIE_SECURE` e `CODELAB_AUTH_ALLOWED_ORIGINS`. Para usar
127.0.0.1, outra porta ou hostname no navegador, acrescente a origem exata.
Não use wildcard. O Compose local permanece em NODE_ENV=development e HTTP;
ativar Secure nele exige servir a aplicação por HTTPS.

Após mudanças, `./scripts/api up` reconstrói e aplica a migração sem reset ou
remoção de volumes. `./scripts/api db-status` verifica o estado. Não forneça
credenciais por argumentos nem versione cookie jars, tokens ou `.local`.

## Verificação e limites

- Tipos e build aprovados; 155 testes rápidos Jest/Supertest aprovados.
- 64 testes de integração aprovados com PostgreSQL descartável, incluindo
  24 de autenticação/autorização, os contratos anteriores e autoria real de Q01.
- Migrações aplicadas duas vezes no teste, sem pendências na segunda aplicação.
- Cobertura de rotação/replay/rollback, expiração configurada, revogação, sessões
  independentes, reinício, papéis atuais, escalada rejeitada, CSRF/origem,
  cookies forjados/duplicados, concorrência, limites persistidos e acesso cruzado
  em questões. Falhas reais de banco retornam 503 sanitizado.
- A integração de execução usa executor HTTP simulado. Não houve nova execução
  real no Judge0 nem teste de navegador de login. A interface React de login é
  uma fatia posterior; a prática anônima E01/F01 mantém seu contrato.

Evidências: [B05.json](evidencias/B05.json). A CI é localmente configurada,
sem execução remota. Próxima tarefa: B06 — turmas e matrículas.

Referências de implementação: [guards NestJS](https://docs.nestjs.com/guards),
[autorização NestJS](https://docs.nestjs.com/security/authorization) e
[prevenção de CSRF OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
