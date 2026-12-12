# Como contribuir

Obrigado pelo interesse! O Bem-te-vi é feito para que qualquer pessoa entenda as
contas públicas da própria cidade, então toda ajuda conta: corrigir um número, sugerir
uma fonte, melhorar um texto ou escrever código.

## Formas de ajudar sem programar

- **Achou um número errado?** Abra uma [issue de dado incorreto](https://github.com/Enrikenobi/observa-brasil-data/issues/new?template=dado_incorreto.yml)
  com o município (ou código IBGE), o ano, o valor que aparece no site e o link da fonte oficial.
- **Algo quebrado ou confuso no site?** Abra uma [issue de bug](https://github.com/Enrikenobi/observa-brasil-data/issues/new?template=bug.yml).
- **Conhece uma base pública útil** (com API ou arquivo aberto)? Sugira em uma
  [issue de ideia ou fonte](https://github.com/Enrikenobi/observa-brasil-data/issues/new?template=ideia.yml).

## Preparar o ambiente

```bash
bun install                                    # Bun 1.4+; não use npm/yarn (o lock é bun.lock)
cp .env.example .env
bun run dev
```

ETL: Python 3.12, sem dependências externas. Veja [`etl/README.md`](etl/README.md).

## Antes de abrir um pull request

Rode as mesmas checagens do CI:

```bash
bun run lint
bun run typecheck
bun run test
bun run build
cd etl && python -m unittest discover -s tests -t .   # se mexeu no ETL
```

E siga estas regras:

1. **Um assunto por PR**, com descrição do que muda e por quê. Para telas, inclua um print.
2. **Não edite `public/data/` à mão.** Esses arquivos são gerados pelo ETL. Se um dado está
   errado, corrija o cálculo em `etl/` (com teste) ou abra uma issue.
3. **Só dados públicos e oficiais**, sem chave de acesso sempre que possível. Diga a fonte,
   o endpoint e a periodicidade. Nada de raspagem de sites que proíbem isso.
4. **Regras de cálculo ficam documentadas**: se mudar como um indicador é calculado, atualize
   `etl/README.md` (seção "Decisões de cálculo") e a página `/metodologia`.
5. **Linguagem cuidadosa.** O site fala de prefeituras e pessoas reais. Descreva o que o dado
   mostra ("gastou mais do que arrecadou em 2025") e não acuse ("desviou", "roubou"). Separe
   déficit de dependência de transferências e compare cidades só com pares parecidos.
6. **Nunca commite segredos** (`.env`, tokens, strings de conexão).
7. Textos da interface e da documentação em **português do Brasil**.

## Estrutura

- `src/routes/`: páginas (roteamento por arquivo do TanStack Start; veja `src/routes/README.md`).
- `src/lib/`: regras de cálculo (`contas.ts`, `analytics.ts`) e leitura dos dados (`api/`).
- `etl/observa_etl/`: um módulo por fonte e a etapa `publicar`, que grava `public/data/v2`.
- `docs/`: contrato de dados e deploy.

## Convivência

Seja respeitoso e parta do princípio de que a outra pessoa está de boa-fé. Ataques pessoais,
assédio ou discriminação não são aceitos em issues, PRs ou discussões. Problemas podem ser
levados ao mantenedor por uma issue ou, se for algo sensível, pelo perfil do GitHub dele.

## Licença

Ao contribuir, você concorda que o seu código seja publicado sob a licença [MIT](LICENSE) e
que mudanças nos dados gerados sigam a [CC BY 4.0](LICENSE-DADOS.md).
