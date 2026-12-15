# Retirada do Rails e do protótipo `/mvp`

**Estado em 15 de dezembro de 2026:**

- **Rails apagado**, a pedido do usuário, **sem backup novo** (decisão dele).
- **Protótipo `/mvp`: retirada ainda proposta**, aguardando aprovação.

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

**O que sobrou do Rails:** só o snapshot privado de 7/11/2026 em
`.local/migration-r01/2026-11-07T22-52-11-622Z/`:

- `codelab-rails.tar.gz`, igual à pasta apagada exceto `log/` e `tmp/`;
- `codelab-rails.sql`, o dump do banco antigo. O banco ainda rodou até 9/11, de
  modo que registros do Solid Queue desses dois dias não estão no dump.

O snapshot não foi apagado. Se ele também for apagado, a retirada não tem mais
volta.

## Proposta pendente — protótipo `/mvp`

### Inventário

| Item | Estado |
| --- | --- |
| `judge0/public/mvp/` (3 arquivos) | Em Git desde `fc6e786`. Montado no serviço `server` por `docker-compose.cgroups-v2.yml`; `http://localhost:2358/mvp/` responde 200. |
| Testes e CI do protótipo no `judge0` | `test/browser/` (3 arquivos), `playwright.config.cjs`, `package.json`, `package-lock.json`, `.node-version`, job `browser` em `.github/workflows/tests.yml` e os modos `browser`/`all` de `scripts/test`. |
| Compose privado `.local/judge0/docker-compose.yml` | Também monta o `/mvp`, por caminho absoluto. Foi usado para criar `db` e `redis`. |

O `codelab-api` e o `codelab-web` não dependem do protótipo.

### Decisões

| # | Decisão | Recomendação | Alternativa |
| --- | --- | --- | --- |
| D4 | Protótipo `/mvp` | Tirar do `judge0` (código, montagem, testes e CI), com uma tag local `prototipo-codelab-mvp` no último commit que o contém | Só desmontar do servidor e manter os arquivos |
| D5 | Plano antigo do `judge0` | Marcar `PLANO_DE_TRABALHO.md` como histórico e apontar para o plano da API | Reescrever o plano antigo |

As decisões D1 a D3 (pasta, volume e imagens do Rails) foram resolvidas pelo
usuário: apagar, sem backup.

### Etapas

**Pré-condição:** nenhuma turma ou avaliação real em andamento. A etapa 3
reinicia o `server` do Judge0 por alguns segundos. O reconciliador da R2 conclui
sozinho as avaliações pendentes, sem repetir `POST`.

A ordem importa. Se a pasta sumir enquanto um Compose ainda a monta, o Docker
cria no próximo `up` uma pasta vazia de root no lugar dela.

1. Criar a tag local `prototipo-codelab-mvp` no `HEAD` atual do `judge0`
   (`01d1638`). Não é enviada a nenhum remoto.
2. Tirar a linha `./public/mvp:/api/public/mvp:ro` de
   `docker-compose.cgroups-v2.yml` e a linha equivalente do compose privado
   `.local/judge0/docker-compose.yml`, guardando antes uma cópia dele em
   `.local/`.
3. Recriar só o `server`: `cd judge0 && ./scripts/local up -d --no-deps --wait server`.
   Conferir `/version` com 200 e `/mvp/` com 404. **Nunca** usar
   `docker compose down`, `-v` ou `--remove-orphans` no projeto `tcc-judge0`.
4. Apagar `public/mvp/`, `test/browser/`, `playwright.config.cjs`,
   `package.json`, `package-lock.json` e `.node-version`; tirar o job `browser`
   da CI e os modos `browser`/`all` de `scripts/test` (`all` passa a ser só
   `unit`).
5. Atualizar a documentação do `judge0`:
   - `README.md` e `docker/cgroups-v2/README.md` (endereço do CodeLab e tabela
     de edição);
   - `TESTING.md` (seção do navegador);
   - `AGENTS.md` (regra do protótipo);
   - `docs/tcc/PROTOTIPO_INTERFACE.md`: nota de retirada, com a tag;
   - `docs/tcc/PLANO_DE_TRABALHO.md` e `ARQUITETURA_NEST_REACT.md`: marcar como
     histórico e apontar para o plano da API (D5).
6. Verificar:
   - `./scripts/test unit` e `bash -n` em `scripts/local` e `scripts/test` no
     `judge0`;
   - `./scripts/test-backend-real` no `codelab-api`: as 42 operações com o
     Judge0 real, depois da recriação do `server`;
   - API e web `ready`;
   - `git diff --check`.
7. Commits, só quando o usuário pedir: `judge0`
   `chore: retire the CodeLab prototype from the executor` e `codelab-api`
   `docs(plan): record Rails and prototype retirement`.

**Como voltar atrás:** `git revert` do commit do `judge0` (ou
`git checkout prototipo-codelab-mvp -- …`), devolver a montagem aos dois compose
e recriar o `server`.
