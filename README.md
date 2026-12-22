# Bem-te-vi

**Para onde vai o dinheiro das prefeituras e dos estados, contado com dados públicos oficiais.**

[![CI](https://github.com/Enrikenobi/bem-te-vi/actions/workflows/ci.yml/badge.svg)](https://github.com/Enrikenobi/bem-te-vi/actions/workflows/ci.yml)
[![ETL dados públicos](https://github.com/Enrikenobi/bem-te-vi/actions/workflows/etl.yml/badge.svg)](https://github.com/Enrikenobi/bem-te-vi/actions/workflows/etl.yml)
[![Licença do código: MIT](https://img.shields.io/badge/c%C3%B3digo-MIT-blue)](LICENSE)
[![Licença dos dados: CC BY 4.0](https://img.shields.io/badge/dados-CC%20BY%204.0-green)](LICENSE-DADOS.md)

🌐 **Site:** <https://bemtevi-br.vercel.app>

O Bem-te-vi junta as contas dos **5.569 municípios** e dos **27 estados** num só
lugar e responde perguntas que qualquer pessoa deveria conseguir responder sobre a
própria cidade:

- A prefeitura gasta mais do que arrecada? Há quantos anos?
- De onde vem cada R$ 100 que ela recebe: do próprio município, da União, do estado?
- Ela consegue pagar a câmara e a prefeitura com o que arrecada sozinha?
- Quanto gastou com shows, e como isso se compara com saúde e educação?
- Quanto de emendas parlamentares recebeu, e de quais deputados e senadores?
- Com quem a prefeitura assinou contrato, e quantos foram sem licitação ou logo abaixo do limite de dispensa?
- Quem são o prefeito e os vereadores, e quanto custa a câmara?

Tudo vem de fontes oficiais e abertas (IBGE, Tesouro Nacional, SICONFI, PNCP,
DATASUS, Portal da Transparência, TSE, Câmara, Senado e Receita Federal),
atualizadas todo mês por um ETL em Python que roda no GitHub Actions. Não há
cadastro nem chave de API: o site lê arquivos JSON estáticos publicados neste
repositório. Só a busca completa de contratos usa um banco Postgres (Neon).

## O que tem no site

| Página                                                                      | O que mostra                                                                                                                                                                             |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                                                         | apresentação do projeto, com os números mais recentes                                                                                                                                    |
| `/painel`                                                                   | visão geral do país e alertas das contas                                                                                                                                                 |
| `/municipios` e `/municipios/{código IBGE}`                                 | busca e perfil de cada cidade: receitas, despesas, semáforo fiscal, CAPAG, saúde, contratos, emendas, prefeito e câmara                                                                  |
| `/mapa`                                                                     | mapa das 5.570 cidades: anos no vermelho, dependência, receita e PIB por habitante, pessoal, CAPAG, saúde, educação, mortalidade, emendas e shows; zoom por estado e link compartilhável |
| `/estados` e `/estados/{UF}`                                                | os 27 governos estaduais e o semáforo dos municípios de cada UF                                                                                                                          |
| `/contas`                                                                   | quem gasta mais do que arrecada, déficit crônico, caixa negativo, pessoal acima do limite                                                                                                |
| `/quem-financia`                                                            | dependência de transferências da União e do estado                                                                                                                                       |
| `/impostos`                                                                 | para onde vai o dinheiro e se a cidade cumpre os pisos de saúde (15%) e educação (25%)                                                                                                   |
| `/contratos`                                                                | busca nos contratos das prefeituras publicados no PNCP, com os maiores fornecedores                                                                                                      |
| `/limite-dispensa`                                                          | contratos logo abaixo do limite de dispensa e em série com o mesmo fornecedor                                                                                                            |
| `/shows`                                                                    | contratações de artistas por inexigibilidade                                                                                                                                             |
| `/camaras`                                                                  | prefeitos e vereadores eleitos (TSE) e o custo das câmaras                                                                                                                               |
| `/emendas` e `/emendas/{autor}`                                             | quem manda emendas para cada cidade                                                                                                                                                      |
| `/cotas` e `/cotas/{parlamentar}`                                           | cota parlamentar de deputados e senadores, com sinais para conferir                                                                                                                      |
| `/alertas`                                                                  | alertas das contas com dado oficial: 3+ anos no vermelho, pessoal acima do limite, caixa negativo, CAPAG C/D, entregas atrasadas                                                         |
| `/relatorios`                                                               | baixar os arquivos de dados abertos                                                                                                                                                      |
| `/ranking`, `/comparador`, `/receitas`, `/despesas`, `/fpm`, `/indicadores` | rankings, comparação entre cidades e recortes nacionais                                                                                                                                  |
| `/metodologia`                                                              | como cada indicador é calculado                                                                                                                                                          |

Nada é rotulado como "corrupção" ou "suspeito": o site mostra o que os registros
oficiais dizem e o que vale conferir.

Há um seletor de **ano fiscal** no topo (2022 a 2025, conforme a cobertura de cada ano).

## Fontes de dados

Todas públicas e sem chave de acesso. A chave de todos os registros é o **código
IBGE de 7 dígitos** do município.

| Fonte                                                                                                     | O que entra                                                                                      |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [IBGE](https://servicodados.ibge.gov.br/api/docs) Localidades e Agregados                                 | nomes, UF, região, população (estimativa e Censo 2022), PIB                                      |
| [SICONFI / Tesouro Nacional](https://apidatalake.tesouro.gov.br/docs/siconfi/)                            | DCA (receita por origem e despesa por função), RGF (pessoal, caixa, dívida), extrato de entregas |
| [Tesouro Transparente](https://www.tesourotransparente.gov.br/)                                           | FPM mensal, CAPAG de municípios e estados, emendas parlamentares (inclusive "Pix")               |
| [SICONFI / RREO](https://apidatalake.tesouro.gov.br/docs/siconfi/)                                        | aplicação em saúde e educação (pisos constitucionais)                                            |
| [PNCP](https://pncp.gov.br/api/consulta/swagger-ui/index.html)                                            | contratos das prefeituras, dispensas e inexigibilidades, shows                                   |
| [DATASUS TabNet](https://datasus.saude.gov.br/informacoes-de-saude-tabnet/)                               | óbitos infantis (SIM) e nascidos vivos (SINASC)                                                  |
| [Portal da Transparência (CGU)](https://portaldatransparencia.gov.br/download-de-dados)                   | emendas por autor, sanções de empresas (CEIS/CNEP)                                               |
| [TSE](https://dadosabertos.tse.jus.br/)                                                                   | prefeitos e vereadores eleitos (2008–2024), votos, bens, candidatos                              |
| [Câmara](https://dadosabertos.camara.leg.br/) e [Senado](https://www12.senado.leg.br/dados-abertos)       | cota parlamentar (CEAP e CEAPS)                                                                  |
| [Receita Federal](https://dados.gov.br/dados/conjuntos-dados/cadastro-nacional-da-pessoa-juridica---cnpj) | CNPJ dos fornecedores: abertura, situação, capital e sócios                                      |
| [IBGE malhas](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3)                                  | contornos dos municípios para o mapa                                                             |

Os detalhes de cada endpoint, as regras de cálculo e as limitações conhecidas estão
em [`etl/README.md`](etl/README.md). O que ainda é simulado ou não tem fonte aparece
em `metadata.camposSimulados` e num aviso no próprio site.

> **Limitações importantes.** Os números são os que as próprias prefeituras declararam
> ao Tesouro e ao PNCP, com os erros de digitação que vierem junto (contratos acima de
> R$ 5 milhões ficam marcados e fora das somas). Municípios com até 20 mil habitantes
> só são obrigados a publicar no PNCP a partir de 2027. Déficit num ano não é, sozinho,
> sinal de má gestão: leia a [metodologia](https://bemtevi-br.vercel.app/metodologia).

## Usar os dados sem rodar nada

Os arquivos publicados ficam em [`public/data/v2/`](public/data/v2) e também são
servidos pelo site:

| Arquivo                         | Conteúdo                                                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `indice.json`                   | resumo de todos os municípios (linhas compactas, ordem das colunas em `colunas`) e agregados nacionais do ano mais recente |
| `indice-{ano}.json`             | o mesmo para anos anteriores com boa cobertura                                                                             |
| `municipios/{ibge}.json`        | série histórica e indicadores de um município                                                                              |
| `estados.json`                  | os 27 governos estaduais                                                                                                   |
| `saude.json`, `shows/{UF}.json` | mortalidade infantil e gasto com shows                                                                                     |
| `shows-recentes.json`           | as últimas contratações de show de cada UF                                                                                 |
| `contratos.json`                | resumo nacional dos contratos das prefeituras                                                                              |
| `sinais/`                       | por cidade: contratos sem licitação, perto do limite de dispensa e dados dos fornecedores                                  |
| `emendas/`                      | emendas por cidade e por autor                                                                                             |
| `politica/`                     | prefeitos, vereadores e câmaras por cidade                                                                                 |
| `cotas/`                        | cota parlamentar por deputado e senador                                                                                    |
| `mapa/`                         | contornos das cidades (Brasil e um arquivo por UF) em caminhos SVG                                                         |

```bash
curl -s https://bemtevi-br.vercel.app/data/v2/municipios/3550308.json | jq '.'
```

O formato está tipado em [`src/lib/api/contracts-v2.ts`](src/lib/api/contracts-v2.ts).
Os dados são publicados sob [CC BY 4.0](LICENSE-DADOS.md): pode usar em reportagem,
pesquisa ou outro site, desde que cite o Bem-te-vi e as fontes oficiais.

## Rodar o site localmente

Requisitos: [Bun](https://bun.sh) 1.4+ (o projeto usa `bun.lock`; não use `npm install`).

```bash
git clone https://github.com/Enrikenobi/bem-te-vi.git
cd bem-te-vi
bun install
cp .env.example .env    # já aponta para os dados reais em public/data/v2
bun run dev             # o endereço local aparece no terminal
```

| Comando                                               | Para quê                    |
| ----------------------------------------------------- | --------------------------- |
| `bun run dev`                                         | servidor de desenvolvimento |
| `bun run build`                                       | build de produção           |
| `bun run lint` / `bun run typecheck` / `bun run test` | as mesmas checagens do CI   |
| `bun run format`                                      | Prettier                    |

Variáveis (veja [`.env.example`](.env.example)):

| Variável                   | Valores                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| `VITE_OBSERVA_DATA_SOURCE` | `api` lê os arquivos do ETL; `mock` usa dados fictícios de demonstração                     |
| `VITE_OBSERVA_API_URL`     | `/data/v2` (pasta dos arquivos publicados)                                                  |
| `DATABASE_URL`             | opcional: Postgres (Neon) da busca de contratos; sem ela, a busca avisa que está fora do ar |

## Rodar o ETL

Requisito: Python 3.12, só a biblioteca padrão.

```bash
cd etl
python -m unittest discover -s tests -t .
python -m observa_etl base --ufs AC --out /tmp/base.json      # teste rápido com uma UF
python -m observa_etl uf --base /tmp/base.json --uf AC --data-dir ../public/data/v2 --out /tmp/parte-AC.json
python -m observa_etl publicar --base /tmp/base.json --partes /tmp/parte-*.json --out-dir /tmp/v2
```

Em produção, os workflows rodam uma vez por mês (os shows, toda semana) ou à mão (**Actions → Run workflow**)
e faz commit dos arquivos em `public/data/v2`. Na `main`, esse commit dispara o deploy.

| Workflow                                                       | Dia   | O que gera                                                                       |
| -------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------- |
| [`etl.yml`](.github/workflows/etl.yml)                         | 10    | índice, municípios, estados, saúde, shows e contratos (horas: limite do SICONFI) |
| [`shows.yml`](.github/workflows/shows.yml)                     | terça | shows publicados no PNCP no mês passado e no atual                               |
| [`politica.yml`](.github/workflows/politica.yml)               | 12    | prefeitos, vereadores e câmaras                                                  |
| [`emendas.yml`](.github/workflows/emendas.yml)                 | 13    | emendas por autor                                                                |
| [`sinais.yml`](.github/workflows/sinais.yml)                   | 13    | sinais dos contratos                                                             |
| [`fornecedores.yml`](.github/workflows/fornecedores.yml)       | 14    | fornecedores (Receita, CEIS/CNEP, TSE)                                           |
| [`limite.yml`](.github/workflows/limite.yml)                   | 15    | contratos perto do limite de dispensa                                            |
| [`cotas.yml`](.github/workflows/cotas.yml)                     | 16    | cota parlamentar                                                                 |
| [`mapa.yml`](.github/workflows/mapa.yml)                       | à mão | contornos das cidades (a malha do IBGE muda pouco)                               |
| [`contratos-banco.yml`](.github/workflows/contratos-banco.yml) | à mão | contratos do ano corrente só no banco da busca                                   |

Os workflows que leem ou gravam contratos usam o segredo `NEON_DATABASE_URL`.

## Como o projeto está organizado

```
src/
  routes/        páginas (roteamento por arquivo do TanStack Start)
  components/    componentes de interface (shadcn/ui + Tailwind)
  lib/           regras de cálculo (contas.ts, pisos.ts, mapa-municipal.ts...) e leitura dos dados (api/)
etl/
  observa_etl/   coletores por fonte (ibge, siconfi, tesouro, pncp, datasus, emendas, cotas, politica,
                 fornecedores, sinais) e publicação
  sql/           tabelas do banco de contratos
scripts/         geração dos contornos do mapa
  tests/         testes do ETL
public/data/v2/  dados publicados (gerados pelo ETL, não edite à mão)
docs/            contrato de dados, deploy na Vercel e documento de visão
```

Stack: TanStack Start, React 19, Vite 7, Tailwind CSS 4, shadcn/ui, Recharts; ETL em Python 3.12.
Hospedagem na Vercel ([`docs/deploy-vercel.md`](docs/deploy-vercel.md)). O banco Postgres
(Neon) guarda só os contratos completos do PNCP, para a busca em `/contratos`.

## Contribuir

Correções de dados, novas fontes, melhorias de texto e de acessibilidade são muito
bem-vindas. Leia o [guia de contribuição](CONTRIBUTING.md) antes de abrir um PR. Achou
um número que não bate com a fonte oficial? Abra uma
[issue de dado incorreto](https://github.com/Enrikenobi/bem-te-vi/issues/new?template=dado_incorreto.yml).

## Licença

- **Código:** [MIT](LICENSE).
- **Dados publicados** em `public/data/`: [CC BY 4.0](LICENSE-DADOS.md). As bases de origem
  são dados abertos do governo federal; cite também a fonte oficial de cada número.

O Bem-te-vi é um projeto independente e não tem vínculo com nenhum órgão público.
