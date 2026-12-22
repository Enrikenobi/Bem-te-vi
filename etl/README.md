# ETL de dados públicos

Gera os dados do site para **todos os municípios do IBGE** (5.569; Brasília fica
de fora porque o DF presta contas ao SICONFI como estado), a partir de fontes
abertas e sem chave de acesso. A chave de todos os registros é o **código IBGE
de 7 dígitos**.

Saída (formato em `src/lib/api/contracts-v2.ts`):

| Arquivo | Conteúdo | Tamanho |
| --- | --- | --- |
| `public/data/v2/indice.json` | resumo de todos os municípios em linhas compactas (ordem em `colunas`), receitas por origem, despesas por função e agregados nacionais | ~2 MB (~0,5 MB comprimido) |
| `public/data/v2/municipios/{ibge}.json` | série histórica, indicadores e DCA por exercício (em reais) de um município | ~3 KB cada |
| `public/data/v2/estados.json` | os 27 governos estaduais: série, fontes da receita, RGF, CAPAG, emendas e o semáforo dos municípios da UF | ~150 KB |
| `public/sitemap.xml` | páginas do site + uma URL por estado e por município | |

| Fonte | O que entra | Endpoint |
| --- | --- | --- |
| IBGE Localidades | nome, UF, região, código | `servicodados.ibge.gov.br/api/v1/localidades/municipios` |
| IBGE Agregados 6579 e 4709 | população estimada e Censo 2022 | `/api/v3/agregados/.../localidades=N6[all]` |
| IBGE Agregados 5938 | PIB a preços correntes (último ano); o per capita usa a população do mesmo ano | idem |
| SICONFI DCA Anexo I-C | receita líquida por origem (FPM, ICMS, IPTU, ISS, Fundeb, SUS…) | `apidatalake.tesouro.gov.br/ords/siconfi/tt/dca` |
| SICONFI DCA Anexo I-E | despesa empenhada por função | idem |
| SICONFI extrato de entregas | pontualidade de RREO, RGF, DCA e MSC (campo `transparencia`) | `.../tt/extrato_entregas` |
| Tesouro Transparente | FPM mensal creditado e bruto (antes da retenção do Fundeb) | CSV mensal do dataset "Transferências Constitucionais para Municípios" |
| SICONFI RGF (último período do ano) | despesa com pessoal sobre a RCL, caixa livre depois dos restos a pagar, dívida (estados) | `.../tt/rgf` (RGF completo ou Simplificado, conforme a periodicidade da prefeitura no extrato) |
| SICONFI RREO 6º bimestre, anexo 14 (RREO completo ou, nas cidades pequenas, "RREO Simplificado") | % aplicado e mínimo em educação (MDE), FUNDEB em salários e saúde (ASPS), de municípios e estados (`pisos`, colunas `educacaoPct`, `fundebPct`, `saudePct`). Os anexos 08 e 12 não saem na API | `.../tt/rreo` |
| Tesouro Transparente, CAPAG | nota A+ a D e os 3 indicadores, municípios (XLSX) e estados (CSV), publicação mais recente | datasets `capag-municipios` e `capag-estados` |
| INEP, IDEB por município | IDEB observado de todas as edições, anos iniciais e finais, redes municipal, estadual e pública (`ideb.json`; colunas `idebIniciais` e `idebFinais` = rede municipal na última edição). Baixado por `scripts/ideb_ano.sh` | `download.inep.gov.br/ideb/resultados/divulgacao_{etapa}_municipios_{ano}.zip` |
| SI-PNI via TabNet, "Imunizações - Cobertura" | cobertura de BCG, rotavírus, penta, pneumocócica, pólio, meningocócica C e tríplice viral D1 nos 3 últimos anos publicados (o TabNet vai até 2022; de 2023 em diante o Ministério só publica em painel, sem download). Colunas `vacinasNaMeta` e `vacinasTotal` | `tabnet.datasus.gov.br/cgi/webtabx.exe?bd_pni/cpnibr.def` (só http) |
| Tesouro Transparente, emendas | emendas individuais e de bancada pagas, com transferências especiais ("Pix"), por ente e ano | dataset `emendas-parlamentares-individuais-e-de-bancada` |

## Etapas

1. `base`: IBGE, FPM, CAPAG e emendas, poucas chamadas que já trazem todos os entes.
2. `uf`: SICONFI dos municípios de uma UF (no Actions, um job por UF, até 9 em
   paralelo, 3 pedidos por job). Exercícios fechados são lidos do arquivo já
   publicado de cada município; só o exercício corrente e o extrato são rebuscados.
3. `estados`: DCA e RGF dos 27 governos estaduais, em paralelo às UFs.
4. `publicar`: junta tudo e grava os arquivos. Se o job de uma UF falhar, os
   municípios dela ficam com a publicação anterior.
5. `ideb` e `vacinas`: rodam em paralelo; se o INEP ou o TabNet falharem, o
   `publicar` usa o `ideb.json` ou o `vacinas.json` já publicado. A etapa
   `enriquecer` (workflow `resultados.yml`, manual) junta os dois aos arquivos
   publicados sem refazer o ETL inteiro, por exemplo quando sai um IDEB novo.

## Rodar

```bash
cd etl
python -m unittest discover -s tests -t .
python -m observa_etl base --ufs AC --out /tmp/base.json            # teste rápido com uma UF
python -m observa_etl uf --base /tmp/base.json --uf AC --data-dir ../public/data/v2 --out /tmp/parte-AC.json
python -m observa_etl publicar --base /tmp/base.json --partes /tmp/parte-*.json --out-dir /tmp/v2
```

Só usa a biblioteca padrão do Python 3.12. As respostas ficam em `etl/.cache`
(ignorado pelo git) para reexecuções rápidas.

## Agendamento

`.github/workflows/etl.yml` roda no dia 10 de cada mês (e manualmente em
Actions → "ETL dados públicos" → Run workflow, com opção de rodar só algumas UFs)
e faz commit dos arquivos na branch. Na `main`, esse commit dispara o deploy da Vercel.

`.github/workflows/sinais.yml` roda no dia 13 e gera `public/data/v2/sinais/municipios/{ibge}.json`
(sinais de alerta dos contratos, fase 1, `observa_etl/sinais.py`): lê no PNCP as dispensas e
inexigibilidades municipais (um job por mês de publicação), cruza com os contratos do ano no banco
(Neon) para contar quantos saíram sem licitação, e consulta o detalhe da contratação de cada contrato
listado no site (modalidade, amparo legal e orçamento sigiloso). Os detalhes já consultados ficam no
cache do Actions entre execuções. Textos neutros: nada afirma irregularidade.

`.github/workflows/shows.yml` roda toda terça (`observa_etl/shows.py`) e atualiza só os shows: lê no
PNCP as inexigibilidades publicadas no mês passado e no atual, troca as desse período em
`public/data/v2/shows/{UF}.json` e refaz o bloco `shows` das cidades e as colunas dos índices. UF que
falhar fica como estava, e a semana seguinte cobre o mesmo período. A leitura dos dois últimos anos
inteiros continua no `etl.yml`, todo mês.

`.github/workflows/fornecedores.yml` roda no dia 14 e gera
`public/data/v2/sinais/fornecedores/municipios/{ibge}.json` (fases 2 a 4, `observa_etl/fornecedores.py`)
com o que os dados oficiais mostram dos fornecedores publicados no site: abertura, situação e capital
social (CNPJ da Receita, versão mensal mais recente, 10 partes baixadas em paralelo e filtradas só
pelos CNPJs do site), sanções do CEIS e do CNEP (último arquivo publicado pela CGU), sócios com o mesmo
nome de candidatos do TSE (2016–2024; quando o TSE publica o CPF, só vale se os 6 dígitos que a Receita
mostra batem) e, só na Paraíba, sócios na folha municipal publicada pelo TCE-PB (nome e 6 dígitos do
CPF). Nada vai para o banco; os arquivos brutos ficam no runner.

Municípios sem DCA entregue no período ficam em `semDados` no índice, para a
cobertura ser contada, e não aparecem nas telas de finanças.

## O que ainda é simulado

A lista fica em `metadata.camposSimulados` e aparece no aviso do site:
IDHM, eficiência e score municipal (IDEB, mortalidade infantil, cobertura
vacinal e contratos já vêm de fonte oficial e saem da lista quando publicados). No snapshot real, `idh` e `eficiencia` vêm `null` e
contratos e alertas fixos vêm vazios; os alertas exibidos são derivados das
regras analíticas sobre os dados reais.

## Decisões de cálculo

- Receita: realizada bruta menos deduções (Fundeb e outras), exceto intraorçamentária.
- Despesa: empenhada, exceto intraorçamentária. Funções 15, 16 e 17 viram
  "Infraestrutura"; o que não tem categoria própria vai para "Outras".
  "Pessoal" não é função orçamentária e não aparece no snapshot real.
- Exercício: o mais recente com DCA entregue (tenta o ano passado primeiro).
- "De onde vem cada R$ 100" (`fontes`): própria = impostos, taxas, contribuições e outras
  receitas correntes do próprio ente; União = contas 1.7.1 e 2.4.1; estado = 1.7.2 e 2.4.2;
  Fundeb = 1.7.5.1; empréstimos = 2.1; o resto é "outras". Dependência = (União + estado + Fundeb) / total.
- Déficit: despesa empenhada maior que a receita no ano. `deficitAnos` conta em quantos dos
  exercícios com DCA isso aconteceu; 3 ou mais é déficit crônico.
- Caixa livre: disponibilidade líquida dos recursos não vinculados depois dos restos a pagar
  (RGF Anexo 5, linha I). Negativo = compromissos sem dinheiro livre para pagar.
- Estrutura: receita própria dividida pela despesa das funções 01 (Legislativa) e 04
  (Administração). Abaixo de 1, o município não paga a câmara e a prefeitura com o que arrecada.
- Exercícios de DCA guardados por versões antigas do ETL (sem `fontes`) são rebuscados uma vez.
- Brasília fica de fora porque o DF presta contas ao SICONFI como estado.
- O FPM mensal casa o município por nome + UF (o CSV do Tesouro não tem código IBGE); grafias diferentes aparecem como aviso no log e ficam fora da soma nacional.

### Prefeito em exercício

O TSE só registra quem foi eleito. Para mostrar quem governa de fato, `politica.py`:

- casa os prefeitos e vices eleitos em 2024 com os candidatos da eleição geral de 2026
  (`consulta_cand_2026.zip`) por nome completo e data de nascimento. Prefeito candidato a outro cargo
  precisa renunciar seis meses antes (CF, art. 14, § 6º), até 4/4/2026; o vice assume. Se o vice também
  foi candidato, o site não dá nome a quem governa;
- aplica `etl/dados/trocas_prefeito.csv`: mortes, cassações sem eleição suplementar e afastamentos,
  uma linha por troca, sempre com fonte (`fonte_url` https obrigatório). Essa lista vale sobre a dedução
  do TSE. Eleições suplementares já vêm no `consulta_cand_2024.zip`.
