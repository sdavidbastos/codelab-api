# Retirada do Rails e do protótipo `/mvp`

**Estado em 15 de dezembro de 2026:**

- **Rails apagado**, a pedido do usuário, **sem backup novo** (decisão dele).
- **Protótipo `/mvp` retirado**, a pedido do usuário (decisões D4 e D5 como
  recomendadas).

Corresponde à parte "retirada do Rails do fluxo ativo" do antigo R04
(`judge0/docs/tcc/PLANO_DE_TRABALHO.md`).

## Por que agora

A B15 e o R04 condicionavam a retirada à validação da substituição pela
interface. A T21 fez essa validação em 15/12/2026 (publicação, envio, resultado e
acompanhamento pelo React, com o Judge0 real). Depois dela vieram a F08
(cadastro) e a F09 (troca de senha).

O Rails nunca chegou a ter funcionalidade educacional. Era o esqueleto da T06:
página inicial, `/up`, `/ready`, as tabelas do Solid Queue e um job que lia
`/version` do Judge0. O protótipo `/mvp` foi substituído pela prática (F01/E01)
e pelas atividades (F05/F06). Além disso, ele chama o Judge0 direto do navegador
e traz no JavaScript os exercícios com as saídas esperadas, o que a arquitetura
atual proíbe.

## Execução — Rails (15/12/2026)

Pedido do usuário: "apague o codelab sem backup". A etapa de backup do plano foi
dispensada por ele.

Antes de apagar, conferimos que só os três contêineres parados do Rails usavam a
pasta e o volume. Removido, sempre por nome, sem `docker compose down`:

| Item | Como |
| --- | --- |
| Contêineres `tcc-judge0-education-web-1`, `-worker-1`, `-db-1` (parados desde 9/11) | `docker rm`, sem `-f` |
| Volume `tcc-judge0_education-data` (74,6 MB; só tabelas do Solid Queue) | `docker volume rm` |
| Imagens `tcc-codelab:local`, `:dependencies`, `:tooling` (cerca de 2,1 GB) | `docker image rm` |
| Pasta `codelab/` (516 KB, fora de Git, com `.local/codelab.env`) | `rm -rf` |

Verificação logo depois:

- nenhum contêiner, volume ou imagem do Rails restante;
- Judge0 `/version` 200;
- API `ready` 200 e web 200, sem reconstrução;
- o volume `tcc-judge0_data` do Judge0 está intacto.

Não foi tocado:

- o Judge0 inteiro;
- a imagem `postgres:16-bookworm@sha256:5264…`, que é a da API;
- as imagens `tcc-codelab-web:*`, do React;
- o `.local/` da raiz.

**Snapshot antigo:** a última cópia do Rails estava no snapshot privado de
7/11/2026, em `.local/migration-r01/2026-11-07T22-52-11-622Z/`:

- `codelab-rails.tar.gz`, igual à pasta apagada exceto `log/` e `tmp/`;
- `codelab-rails.sql`, o dump do banco antigo;
- `legacy-rails-git/`, um Git sem commits.

Esses três itens também foram apagados em 15/12/2026, a pedido do usuário, e
**a retirada do Rails não tem mais volta**.

Logo depois, também a pedido do usuário, a pasta inteira
`.local/migration-r01/` foi apagada. O resto dela tinha sido conferido antes e
era redundante:

- `judge0-history.bundle`: todos os commits já estão no repositório `judge0`;
- `judge0-working-tree.tar.gz`: o código era igual ao commit `01d1638`, e só a
  documentação era mais antiga. A configuração privada dentro dele era idêntica
  à atual;
- `project-skills.tar.gz`: versões antigas das skills atuais;
- `inventory.json`: índice do snapshot.

O único item sem outra cópia era `judge0.sql`, um dump do banco do Judge0 de
7/11, só com execuções sintéticas, que continuam no banco atual do executor.

## Execução — protótipo `/mvp` (15/12/2026)

Pedido do usuário: "faça os commits e retire o mvp".

**Antes:**

- `judge0/public/mvp/` (3 arquivos, em Git desde `fc6e786`) era montado no
  `server`, e `http://localhost:2358/mvp/` respondia 200.
- Havia testes Playwright do protótipo (`test/browser/`,
  `playwright.config.cjs`, `package.json`, `package-lock.json`, `.node-version`),
  o job `browser` na CI e os modos `browser`/`all` de `scripts/test`.
- O compose privado `.local/judge0/docker-compose.yml` também montava a pasta.

**O que foi feito, nesta ordem:**

1. Tag local anotada `prototipo-codelab-mvp` no `judge0`, no último commit que
   contém o protótipo (`ea3e9e0`). Não foi enviada a nenhum remoto.
2. Cópia do compose privado em `.local/retirada-mvp-2026-12-15/`. Depois, a
   linha de montagem saiu dele e de `docker-compose.cgroups-v2.yml`.
3. Remoção, no `judge0`:
   - `public/mvp/`, os testes de navegador, `playwright.config.cjs`,
     `package.json`, `package-lock.json` e `.node-version`;
   - as pastas ignoradas `node_modules/` e `test-results/`;
   - o job `browser` da CI;
   - as entradas de Node/Playwright em `.gitignore` e `.dockerignore`.

   `scripts/test` ficou com `unit` (padrão, também aceito como `all`) e
   `sandbox`.
4. **Reconstrução da imagem.** A montagem não bastava: o Dockerfile copia o
   checkout inteiro (`COPY . .`), e a imagem `tcc-judge0:cgroups-v2` de 7/11
   trazia `/api/public/mvp`.
   - Antes, conferimos que `app/`, `config/` e os scripts da imagem eram iguais
     ao `HEAD`; só documentação diferia.
   - A nova imagem foi construída sob uma etiqueta provisória. As etapas
     pesadas (apt, isolate e gems) vieram do cache; só a cópia do checkout foi
     refeita.
   - Ela passou nos testes Ruby (17 testes, 68 asserções) e no
     `job_test.rb` (6 testes, 13 asserções).
   - Depois virou `tcc-judge0:cgroups-v2`. A anterior ficou como
     `tcc-judge0:cgroups-v2-antes-retirada-mvp` e foi apagada no mesmo dia, a
     pedido do usuário.
5. **Recriação.** Com a fila do Judge0 vazia e nenhum worker ocupado, só
   `server` e `worker` foram recriados
   (`./scripts/local up -d --no-deps --wait server worker`). `db`, `redis` e o
   volume `tcc-judge0_data` não foram tocados.
6. **Documentação do `judge0`:**
   - `README.md`, `docker/cgroups-v2/README.md` e `TESTING.md` deixaram de
     citar o protótipo como disponível;
   - `AGENTS.md` aponta o estado e a arquitetura para este repositório;
   - `PROTOTIPO_INTERFACE.md` ganhou a nota de retirada;
   - `PLANO_DE_TRABALHO.md`, `ARQUITETURA_NEST_REACT.md` e
     `BACKEND_NESTJS_TAREFAS.md` de lá ganharam um aviso de histórico (D5).

**Verificação:**

| Verificação | Resultado |
| --- | --- |
| Judge0 depois da recriação | `/version`, `/docs` e `/isolate` 200; `/mvp/` e `/mvp/app.js` 404; 2 workers disponíveis; o `server` só monta `/judge0.conf` |
| `./scripts/test` no `judge0` (imagem nova) | 17 testes, 68 asserções, sem falhas |
| `bash -n` nos scripts e YAML da CI | aprovados |
| `./scripts/test-backend-real` | **42/42** operações, 143 requisições, 9 execuções reais na imagem nova |
| API e web de desenvolvimento | `ready` 200 e página 200, sem reconstrução |

O `./scripts/test sandbox` do `judge0` (bateria real de isolamento) não foi
repetido. O código de execução da imagem é o mesmo de antes, e o fluxo real
acima executou código de verdade na imagem nova.

**Como voltar atrás:**

1. `git revert` do commit de retirada no `judge0` (ou
   `git checkout prototipo-codelab-mvp -- public/mvp test/browser …`).
2. Devolver a montagem aos dois compose. A cópia do privado está em
   `.local/retirada-mvp-2026-12-15/`.
3. Reconstruir a imagem com o protótipo
   (`./scripts/local up -d --build --wait server worker`). A imagem anterior foi
   apagada; o cache de build torna a reconstrução rápida enquanto existir.
