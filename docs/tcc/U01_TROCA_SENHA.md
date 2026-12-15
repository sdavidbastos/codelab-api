# U01 — troca de senha

Fatia pedida pelo usuário em 15 de dezembro de 2026, fora da sequência B, junto
com a tela F09 do `codelab-web`. Antes dela, a API não tinha como trocar senha:
só cadastro (B04), login, `me` e logout (B05).

## Rota

`POST /api/auth/password`, com sessão de usuário e header `X-CSRF-Token`, como as
outras mutações protegidas. Professor e aluno usam a mesma rota.

```json
{ "currentPassword": "senha atual", "newPassword": "nova senha com 12 a 128 caracteres" }
```

- `currentPassword`: texto de 1 a 128 caracteres, comparado com o hash
  guardado.
- `newPassword`: mesmas regras do cadastro (`CreateUserDto`): 12 a 128
  caracteres, ao menos um que não seja espaço. Espaços e Unicode são mantidos.
  Precisa ser diferente da atual.
- Campos extras são recusados (400).

Em caso de sucesso, a resposta é **200** com o mesmo formato `Session` do login:
cookie novo, `csrfToken` novo e nova expiração (`SESSION_TTL_SECONDS`). O
cliente precisa usar o CSRF novo nas próximas mutações.

## Sessões

A troca encerra **todas** as sessões da conta e abre uma nova só para quem
trocou. Outros navegadores ou computadores conectados à conta voltam para o
login. Quem descobriu a senha antiga perde o acesso que já tinha.

## Respostas

| Status | Quando                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------ |
| 200    | senha trocada; sessão nova                                                                             |
| 400    | corpo inválido ou nova senha igual à atual                                                             |
| 401    | sem sessão de usuário, ou a sessão terminou durante a troca                                            |
| 403    | `error: "CURRENT_PASSWORD_MISMATCH"`: senha atual incorreta; sem esse código, recusa de CSRF ou origem |
| 409    | outra sessão trocou a senha primeiro                                                                   |
| 429    | mais de 5 tentativas da conta em 15 min, certas ou erradas, com `retryAfterSeconds`                    |
| 503    | falha de banco, com mensagem genérica                                                                  |

A senha atual errada nunca gera 401: para o cliente, 401 significa "sem sessão",
e a interface sairia da conta. O código no campo `error`, que já existia no
schema `Error`, separa esse 403 de uma recusa de CSRF. Isso importa quando a
senha foi trocada em outra aba do mesmo navegador.

## Implementação

- `ChangePasswordDto` valida o corpo.
- `AuthService.changePassword`, em ordem:
  1. Consome o limite `password-user` (5 tentativas por conta a cada 15 min,
     contadas em todas as sessões da conta). Cada conferência custa uma
     derivação scrypt, e uma sessão roubada não pode virar um oráculo ilimitado
     da senha atual.
  2. Recusa nova senha igual à atual e confere a senha atual.
  3. Calcula o hash novo fora da transação.
  4. Na transação:
     - um `UPDATE` com compare-and-set no hash conferido, que também trava a
       linha do usuário: trocas simultâneas ficam em fila, sem deadlock, e só
       uma vence;
     - remove a sessão atual (se ela já não existe, desfaz tudo e responde 401);
     - remove as demais sessões da conta;
     - cria a sessão nova.

  Qualquer falha desfaz a troca inteira: a senha antiga e as sessões continuam
  valendo.
- O controller grava o cookie novo e devolve `Session`.
- Nada de senha é registrado em log. O filtro de exceções continua logando só
  rota, status, classe e código nos 5xx e 429.

O contrato passou para **0.4.0**: operação `changePassword` e schema
`ChangePassword`, com os artefatos `contracts/` regenerados. Não há migração.

## Verificação

| Verificação                     | Resultado                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| `./scripts/api test`            | **593/593**, 27 suítes (+11): sessão e CSRF exigidos, senhas repassadas intactas, cookie/CSRF renovados, 9 corpos inválidos |
| `contracts:check` / `verify`    | 0.4.0 aprovado / consumidor isolado aprovado                                                 |
| `./scripts/api test-db`         | **241/241**, 13 suítes (+5)                                                                  |
| `./scripts/test-backend-real`   | **42/42** operações, 143 requisições, 9 execuções reais no Judge0; inclui a troca da aluna |
| Teste real do `codelab-web`     | aluna troca a senha pela tela; o outro navegador volta ao login; entra depois com a nova     |

Os cinco testes novos de integração, em PostgreSQL descartável:

1. Troca com sucesso: resposta conforme o contrato, cookie e CSRF novos, as duas
   sessões antigas recusadas (401), uma única sessão restante, hash novo
   verificável, senha antiga recusada no login e nova aceita.
2. Senha atual errada (403 com o código), nova igual à atual (400) e nova curta
   (400): hash e sessões intactos.
3. Limite por conta somado entre duas sessões: a sexta tentativa recebe 429 com
   `Retry-After`, mesmo com a senha certa. Sessão anônima recebe 401; sem CSRF,
   403 sem o código.
4. Duas trocas simultâneas: uma recebe 200, a outra 409 ou 401. Sobra uma
   sessão, e vale a senha da vencedora.
5. Falha ao gravar a sessão nova (trigger sintético): 503 sem detalhes, hash
   inalterado e sessão anterior ainda válida.

O fluxo B14 (`test/helpers/backend-contract-flow.ts`) exige que toda operação do
contrato seja chamada, então passou a incluir a troca: a aluna, com uma segunda
sessão aberta, erra a senha atual (403 com o código), troca a senha (200), a
segunda sessão recebe 401 e a sessão renovada continua valendo.

O ambiente de desenvolvimento foi reconstruído com `./scripts/api up`, sem
migração. Nenhum exercício padrão foi criado, porque os quatro professores já
tinham os seus. A rota aparece no `/api/openapi.json` 0.4.0, e um `POST` sem
sessão recebe 401. Nenhuma conta foi alterada no banco de desenvolvimento.

## Limites

- Não há recuperação de senha esquecida: exige e-mail transacional, fora do MVP.
  Também não existe comando administrativo para redefinir senha; quem esquece a
  senha fica sem acesso.
- Nome e e-mail não podem ser alterados.
- Um login com a senha antiga que termine no mesmo instante da troca pode criar
  uma sessão que escapa da limpeza. O login não trava a linha do usuário, e a
  janela é de milissegundos.
