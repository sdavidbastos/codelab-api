# B10 — adapter HTTP Judge0 para avaliação

Entrega de 20 de novembro de 2026, complementando o envio/consulta unitários E01.
A B10 prepara o transporte de baterias educacionais; tentativas, persistência
por caso, autorização do envio e consolidação pertencem às B11–B13.

## Contrato interno

`Judge0Port`, exportada por `Judge0Module`, oferece:

| Operação | Resultado |
| --- | --- |
| `version()` | Versão obtida de `/version` como texto simples, sem tentar interpretar JSON |
| `pythonLanguageId()` | Python 3 descoberto em `/languages`, sem ID universal embutido |
| `submit(input)` / `poll(token)` | Contrato unitário E01 preservado |
| `submitBatch([{ id, submission }])` | Um resultado de despacho para cada ID original |
| `pollBatch([{ id, token }])` | Um resultado de consulta para cada ID/token solicitado |

Nenhuma rota pública de lote foi criada. O React continua consumindo somente a
API educacional. `id` é a correlação interna do chamador, não enviado ao motor.
Os arrays de entrada são capturados antes de aguardar HTTP; mutação posterior
não muda o vínculo dos resultados. Não há biblioteca adicional, worker ou fila
própria. `ExecutionsModule` importa o módulo do adapter por DI.

Lotes exigem de 1 a 20 itens, IDs não vazios/únicos e submissões válidas. Consulta
exige tokens UUID únicos, inclusive considerando variantes de caixa. Entradas
internas inválidas lançam `TypeError` sanitizado antes de HTTP, sem dividir ou
reduzir silenciosamente a bateria. `submit` unitário devolve rejeição local para
entrada inválida. Esses contratos recebem dados construídos pelo servidor;
não substituem DTOs, autorização ou persistência de tentativas.

## Envio e aceitação parcial

POST `/submissions/batch?base64_encoded=true&wait=false`, com envelope
`{ submissions: [...] }`. Fonte, entrada e esperado usam UTF-8/Base64 explícitos.
Esperado ausente é omitido; esperado vazio continua sendo string vazia.
Texto malformado que perderia informação na conversão UTF-8 é recusado localmente.

O fork retorna um array **na ordem de criação**, com token ou erros de validação
por item. O adapter exige a mesma cardinalidade para associar posições. Cada ID
recebe um dos resultados:

- `submitted`: HTTP 201, objeto contendo somente token UUID, sem duplicação.
- `rejected`: erros de validação reconhecidos daquele item, inclusive no array
  HTTP 422 quando todos são inválidos. Mensagens brutas são descartadas.
- `uncertain`: objeto inesperado, token ausente/inválido/duplicado, timeout,
  desconexão, 5xx, resposta grande demais, JSON inválido ou protocolo inesperado.

Lote com cardinalidade diferente mantém **todos** os despachos incertos: não é
seguro adivinhar a qual caso pertence um token. Tokens duplicados tornam incertos
os itens envolvidos; confirmações independentes permanecem válidas. HTTP
400/401/403/404/413/429 é tratado como rejeição da requisição antes da aceitação;
422 sem o array esperado permanece incerto. HTTP 503 é conservadoramente incerto.

Há **um único POST**, sem retry, fallback para envios unitários ou fragmentação
automática. Timeout não prova que o motor deixou de criar execuções. B11/B12
devem persistir os casos antes do envio, salvar tokens conhecidos e representar
explicitamente aceitação incerta. Esta fatia não promete atomicidade SQL/HTTP.

## Consulta e falhas parciais

GET `/submissions/batch?tokens=...&base64_encoded=true&fields=token,status,stdout,stderr,compile_output,time,memory`.
O resultado é associado **pelo token**, preservando a ordem dos IDs de entrada.
Reordenação, item `null` e token estrangeiro nunca transferem uma saída para outro
caso. Tokens não solicitados são ignorados; ausências/duplicações ficam indisponíveis.

Resultados internos distinguem:

- `queued` / `running`: status 1/2.
- `completed`: vereditos de programa 3–12/14, incluindo resposta incorreta,
  limite excedido e erro de execução, sem recalcular o veredito no adapter. O motor pode retornar stdout nulo
  para um programa sem saída; isso é preservado separadamente de string vazia.
- `error`: status 13 ou inteiro desconhecido; falha operacional, sem acerto ou nota.
- `unavailable`: esta consulta não estabeleceu um resultado confiável — HTTP
  inválido, falha de transporte, token ausente/duplicado, envelope inválido ou
  conteúdo daquele item malformado. Preservar token/estado e consultar por GET.

Base64, UTF-8, status, memória e tempo são validados. Saídas fora do contrato não
viram resultado aceito. Um item inválido não elimina resultados válidos de outros
tokens. Falha de envelope/transporte deixa todos os itens indisponíveis; o adapter
não repete GET automaticamente nem faz polling próprio.

## Limites e privacidade

`TrustedSubmission.limits` aceita CPU inteira 1–2 s, parede entre CPU e 5 s e
memória 16384–128000 KB, de acordo com a versão B07. Só esses três campos podem
substituir os padrões 2/5/128000. Rede permanece desligada, uma execução, arquivo
máximo 1024 KB e até 20 processos/threads. Campos extras não são espalhados no
payload; callbacks, arquivos adicionais e parâmetros arbitrários não são aceitos.
A prática E01 omite `limits` e conserva seus limites fixos originais.

Cada requisição tem prazo total de **5 s**, inclusive leitura do corpo; resposta
máxima **2 MiB**, sem seguir redirecionamentos. Cada campo de saída é limitado a
65536 unidades de string, com `outputTruncated` explícito. Resposta de lote que
exceda o limite de corpo permanece operacionalmente indisponível/incerta.

Fonte/entrada/esperado, chave, tokens e corpos brutos não são registrados em logs
ou devolvidos por novos endpoints. `ExecutionResult` é dado **interno**, incluindo
stdout/stderr/compilação: um programa pode reproduzir sua entrada oculta nesses
campos. Truncar não os torna públicos. As B11–B13 precisam aplicar projeções
próprias por visibilidade/papel antes de responder ao aluno. A B10 não expõe
bateria oculta na prática anônima nem no React.

## Verificação

```bash
./scripts/api test
./scripts/api test-db
./scripts/test-judge0-real
```

- **389 testes rápidos em 14 suítes**, com **74 novos B10**, aprovados em Docker
  sem rede externa. O adapter conversa com servidor HTTP local sintético:
  versão textual, Base64/UTF-8, limites, aceitação/rejeição parcial, cardinalidade,
  duplicação, respostas reordenadas, ausências, contratos inválidos, timeout de
  POST e leitura de corpo, limite de corpo, retomada GET e nenhuma repetição.
- **140 testes de integração em 9 suítes**, regressão com API/Prisma/PostgreSQL
  descartáveis e motor simulado. Validam também a nova composição DI na prática
  E01, persistência, reinício, autorização e os contratos B04–B09 existentes.
  Migrações reaplicadas sem reset do banco de desenvolvimento; B10 não cria migração.
- **Contrato real:** o runner descobre Python 3 e verifica versão textual,
  aceitação parcial, consulta em lote e regressão unitária com seis execuções
  sintéticas: UTF-8, resposta incorreta, saída vazia, NZEC, CPU e envio unitário.
  Um sétimo item com linguagem inexistente é rejeitado antes de executar.
  O executor observado foi Judge0 1.13.1. Duas verificações anteriores criaram
  cinco execuções cada e pararam numa asserção do runner que exigia string vazia
  onde o motor devolveu stdout nulo. Os vereditos já estavam corretos; o ajuste
  foi no teste, sem mudar a projeção do adapter. Foram 16 execuções sintéticas no
  total da sessão, em três verificações explícitas, sem reenvio automático.

O teste real exige o Judge0 existente iniciado e Docker; ele não inicia/remove
serviços ou volumes. Usa a imagem de teste do backend na rede
`${CODELAB_JUDGE0_NETWORK:-tcc-judge0_default}`. O destino explícito é
`CODELAB_JUDGE0_REAL_URL`, padrão `http://tcc-judge0-server-1:2358`. Para outro
executor protegido, informar `CODELAB_JUDGE0_REAL_AUTH_TOKEN` e, se necessário,
`CODELAB_JUDGE0_REAL_AUTH_HEADER` no ambiente privado; os valores não são impressos.
Nenhuma configuração `.local`, conta ou DATABASE_URL é herdada para esse runner.

Os programas são sintéticos e deixam apenas execuções no motor real. O runner
não usa o PostgreSQL educacional; sua saída contém somente resumo sanitizado,
sem tokens/código/diagnósticos. Cada fase de consulta tem prazo de 30 s entre
requisições limitadas a 5 s, espera de 250 ms e nenhum reenvio de POST. Esse teste
não comprova isolamento do sandbox nem ganho de aprendizagem.

Evidência: [B10.json](evidencias/B10.json). Entrega registrada em commit local, sem nova publicação remota. F05 registrada separadamente no frontend em `59c063d`.
Próxima tarefa: **B11 — tentativas e rodadas**, mantendo B12/B13 separadas.
