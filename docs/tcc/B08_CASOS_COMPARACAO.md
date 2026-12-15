# B08 — casos públicos/ocultos e comparação textual

Entrega de backend em 19 de novembro de 2026. Continua a B07, preservando os
snapshots publicados, e prepara o contrato das atividades B09. A prática E01 e
seu adapter Judge0 não foram alterados.

## Contrato de autoria

Os endpoints de Questions continuam exigindo sessão de professor e autoria do
recurso. Escritas exigem CSRF. Outro professor recebe 404; aluno recebe 403 e
visitante 401. Casos completos só aparecem no detalhe docente autorizado.

Cada objeto de `testCases` passa a aceitar `visibility: "PUBLIC" | "HIDDEN"`.
Omissão em criação e substituições legadas de baterias públicas significa
`PUBLIC`. Null, booleanos, grafias diferentes e campos internos são recusados.
O limite continua em **20 casos no total**, com peso igual no fluxo de avaliação
futuro. `stdin` e `expectedOutput` continuam obrigatórios como strings; vazio,
Unicode, espaços e quebras de linha são preservados no armazenamento.

Entradas exatamente iguais não podem se repetir, inclusive entre visibilidades.
Não há normalização silenciosa da entrada nem aceitação de gabaritos conflitantes.
Um rascunho pode estar vazio ou conter apenas testes ocultos; publicar exige
**ao menos um caso público**. A publicação revalida a bateria dentro da mesma
transação/bloqueio que copia os casos. Nenhuma bateria oculta vazia/puramente
oculta vira publicação válida por uma corrida entre edição e publicação.

Ao substituir uma bateria que já contém casos ocultos, todos os casos enviados
precisam declarar sua visibilidade; a omissão retorna 409 antes de qualquer
alteração. Isso impede que um cliente anterior à B08 converta testes ocultos
em públicos ao reenviar os campos antigos. Atualizar somente título/texto não
requer reenviar a bateria. `testCases: []` continua sendo a remoção explícita
dos casos do rascunho. Alterar visibilidade deliberadamente exige PATCH explícito.

O histórico preserva visibilidade, entradas, gabaritos e explicações do momento
da publicação, com identidades independentes. Revisões exigem abrir rascunho e
geram outra versão. `testCaseCount` nos resumos docentes continua contando todos
os casos; listas não carregam seus valores. A interface F04 integra os controles de
visibilidade e a prévia no React, sobre a base de autoria F03.
[Guia F04](../../../codelab-web/docs/F04_CASOS_PREVIA.md).

Exemplo de corpo de criação (dados inteiramente sintéticos):

```json
{
  "title": "Soma de inteiros",
  "statement": "Leia dois inteiros e imprima a soma, sem mensagens adicionais.",
  "comparisonPolicy": "judge0_text_rstrip_v1",
  "testCases": [
    { "visibility": "PUBLIC", "stdin": "2 3\n", "expectedOutput": "5\n", "explanation": "Exemplo de soma." },
    { "visibility": "HIDDEN", "stdin": "-4 7\n", "expectedOutput": "3\n" }
  ]
}
```

## Política de saída versionada

`comparisonPolicy` no exercício e no snapshot tem o identificador
`judge0_text_rstrip_v1`. É a única política aceita; valores omitidos usam esse
padrão. O campo nunca aceita null, números, objeto ou um nome de algoritmo
arbitrário. PostgreSQL restringe os valores por enum, além do DTO HTTP.

A regra reproduz `IsolateJob#strip` do fork:

1. Dividir a saída em linhas por LF (`\n`).
2. Remover o sufixo ASCII removido por Ruby `rstrip` de cada linha:
   espaço, tabulação, LF, CR, tabulação vertical, form feed e NUL.
3. Unir as linhas por LF e remover esse mesmo sufixo do resultado.
4. Comparar os textos normalizados por igualdade.

Assim, CRLF e uma quebra de linha final são tolerados. Espaços iniciais/internos,
linhas vazias internas, maiúsculas, acentos e representação numérica continuam
significativos: `7.0`, `07` e `7` são diferentes. Não há normalização Unicode,
comparação numérica ou tolerância de ponto flutuante. NBSP e outros espaços
Unicode não são removidos. Não se usa `trimEnd` do JavaScript, cuja regra difere.

Quem aplica a regra é o executor: a API envia `expected_output` e o Judge0 compara
com `IsolateJob#strip`. A comparação **não decide se a execução terminou
corretamente**; erros, limites e falhas operacionais têm precedência (B10–B13).
A cópia TypeScript da regra (`compareTextOutput`), nunca usada fora dos testes e
com regex de custo quadrático, foi removida na R3; `comparison-policy.ts` guarda
só o identificador e a descrição.
Saída esperada vazia continua diferente de ausência de comparação da prática E01.
Mudar a semântica no futuro exige outro identificador de política/versionamento.

## Prévia da visão discente

Nova rota: **GET `/api/questions/:id/versions/:versionNumber/preview`**.
É uma ferramenta do **professor autor**, com a mesma sessão/autoria das demais
rotas; não abre um catálogo público nem concede acesso ao aluno nesta etapa.
Parâmetros UUID/número têm a mesma validação de B07. Versão ausente retorna 404.

O banco seleciona apenas os casos PUBLIC. `studentQuestionVersion` ainda aplica
uma lista explícita de campos e filtra por PUBLIC antes de compor a resposta:
conteúdo, linguagem, limites, política/descrição legível, identificação da versão,
data e casos públicos. Os casos visíveis são renumerados de 1 até sua quantidade,
sem lacunas que exponham posições de testes ocultos. Seus IDs são somente os dos
casos públicos. Nenhum ID/conteúdo/explicação/posição de caso oculto aparece.
Não há contagem de ocultos ou campos arbitrários de persistência/execução.

Todas as respostas sob `/api/questions` usam `Cache-Control: no-store` e
`Pragma: no-cache`, inclusive erros e prévias. A política não substitui a autoria,
que continua sendo aplicada no servidor antes de selecionar/contar/paginar.

A projeção está pronta para ser usada **depois da autorização por atividade e
matrícula da B09**. Ainda não há rota discente de atividades. A seleção segura de
resultados de tentativas (stdout, stderr, mensagem, saída de compilação e outros
dados que podem ecoar uma entrada oculta) precisa ser aplicada nas B11–B13; esta
fatia não cria nem expõe esses resultados. Os testes de projeção já verificam
que campos arbitrários de motor não são serializados a partir da fonte privada.

## Migração e operação local

`20261119000100_test_case_visibility` adiciona enums e campos obrigatórios com
padrões compatíveis: todos os casos anteriores permanecem PUBLIC, e os exercícios
e versões existentes recebem `judge0_text_rstrip_v1`. IDs, datas, conteúdo,
ordem, autoria e numeração são preservados. Nenhuma versão é recriada; não há
reset, schema push nem exclusão de volumes.

```bash
./scripts/api test
./scripts/api test-db
./scripts/api up
./scripts/api db-status
```

## Verificação e limites

- **279 testes rápidos em 12 suítes**, incluindo comparação, validação HTTP,
  sessão/CSRF e seleção explícita de campos, com os serviços de banco simulados.
- **121 testes reais de integração em 8 suítes**, sendo 14 novos de B08,
  usando exclusivamente TEST_DATABASE_URL no PostgreSQL descartável em tmpfs.
- Persistência, publicação/visibilidade imutáveis, prévia sem ocultos, acesso
  cruzado, rejeição de cliente legado ambíguo, concorrência, rollback e restart.
- Replay real de migrações em schema temporário com registros B07: os novos
  padrões foram adicionados sem alterar os demais campos; rollback ao terminar.
  A stack descartável aplicou migrações duas vezes, sem pendências na segunda.
- Normalização conferida em **3.007 textos sintéticos**, comparando a função
  TypeScript compilada com a rotina Ruby extraída do fork, em containers sem
  rede. Isso testa conformidade do comparador, não execução/isolamento Judge0.
- Não há nova execução Judge0, atividade, tentativa educacional ou avaliação
  com pessoas. O comparador e a projeção precisam ser ligados ao fluxo de
  avaliação quando essas etapas forem implementadas.

Evidências em [B08.json](evidencias/B08.json). Entrega registrada em commit local próprio, sem novo push desta tarefa. Próxima tarefa do backend: **B09 — atividades**.
