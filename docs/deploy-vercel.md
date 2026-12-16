# Deploy na Vercel

O frontend (TanStack Start) é publicado na Vercel. O build usa o Nitro, configurado
direto no `vite.config.ts`: quando o build roda na Vercel
(variável `VERCEL` presente), o Nitro escolhe sozinho o preset `vercel` e gera
`.vercel/output` (Build Output API v3) com:

- arquivos estáticos em `static/` (assets com cache imutável de 1 ano);
- uma função Node.js 22 (`__server.func`) que faz o SSR de todas as rotas.

Fora da Vercel (por exemplo, `bun run build` na sua máquina) o Nitro gera um servidor
Node em `.output/`, que roda com `node .output/server/index.mjs`.

## Configuração do projeto na Vercel

| Campo | Valor |
| --- | --- |
| Framework Preset | TanStack Start (detectado automaticamente) ou Other; os comandos vêm do `vercel.json` |
| Root Directory | `./` |
| Install Command | `bun install --frozen-lockfile` (via `vercel.json`) |
| Build Command | `bun run build` (via `vercel.json`) |
| Output Directory | não preencher (o Nitro gera `.vercel/output`) |

## Variáveis de ambiente

As duas variáveis são `VITE_*`, ou seja, entram no bundle **no momento do build** e
ficam visíveis no navegador. Nunca coloque segredos nelas. Depois de alterar uma
variável, é preciso fazer um novo deploy.

| Variável | Production | Preview | Observação |
| --- | --- | --- | --- |
| `VITE_OBSERVA_DATA_SOURCE` | `api` | `api` | `mock` volta para os dados fictícios. |
| `VITE_OBSERVA_API_URL` | `/data/snapshot.json` | `/data/snapshot.json` | Arquivo estático gerado pelo ETL (`etl/`) e servido pelo próprio site. Uma URL que não termina em `.json` é tratada como base de API (`{URL}/snapshot`). |

Com o snapshot do ETL, o site mostra uma faixa neutra com o que ainda é
simulado (lista em `metadata.camposSimulados`). Em modo `mock`, ou se o
snapshot falhar, aparece a faixa de "dados fictícios".

O snapshot é atualizado pelo workflow `ETL dados públicos` (dia 10 de cada mês);
o commit do arquivo na `main` dispara um novo deploy.

## Testar o build da Vercel localmente

```bash
VERCEL=1 bun run build
ls .vercel/output   # config.json, functions/, static/
```

`.vercel/` está no `.gitignore`.
