import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download, ExternalLink, FileJson } from "lucide-react";

import { DataFreshness } from "@/components/data-state";
import { MunicipioPicker } from "@/components/municipio-picker";
import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
import { SourceNote } from "@/components/source-note";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useMunicipiosData, useObservaDataSource } from "@/hooks/use-observa-data";
import { REPO_URL, SITE_URL } from "@/lib/site";

// Antes esta página mostrava relatórios de exemplo com um botão de PDF que não fazia nada.
// Agora lista os arquivos que o site realmente publica, para quem quer os dados brutos.

export const Route = createFileRoute("/relatorios")({
  head: () => ({
    meta: [
      { title: "Baixar os dados — Bem-te-vi" },
      {
        name: "description",
        content:
          "Arquivos abertos com as contas, contratos, emendas e indicadores das 5.570 cidades, gerados a partir de fontes oficiais. Licença CC BY 4.0.",
      },
    ],
  }),
  component: DadosAbertosPage,
});

const ARQUIVOS = [
  {
    caminho: "/data/v2/indice.json",
    titulo: "Todas as cidades, ano mais recente",
    descricao:
      "Receita, despesa, população, anos no vermelho, gasto com pessoal, caixa, nota do Tesouro, emendas, shows e contratos de cada cidade. Formato em colunas: a lista de nomes fica em colunas.municipio.",
    fonte: "IBGE, SICONFI, Tesouro, PNCP, DATASUS",
  },
  {
    caminho: "/data/v2/estados.json",
    titulo: "Os 27 estados",
    descricao: "Contas dos governos estaduais, de onde vem o dinheiro e nota do Tesouro.",
    fonte: "SICONFI, Tesouro",
  },
  {
    caminho: "/data/v2/saude.json",
    titulo: "Mortalidade infantil por cidade",
    descricao:
      "Mortes de menores de 1 ano e nascidos vivos por ano. As chaves são o código do IBGE com 6 dígitos, como no DATASUS.",
    fonte: "DATASUS (SIM e SINASC)",
  },
  {
    caminho: "/data/v2/contratos.json",
    titulo: "Maiores fornecedores das prefeituras",
    descricao: "Empresas com mais dinheiro em contratos publicados pelas prefeituras no ano.",
    fonte: "PNCP",
  },
  {
    caminho: "/data/v2/emendas/resumo.json",
    titulo: "Emendas parlamentares",
    descricao: "Quem mandou emendas e para quais cidades.",
    fonte: "Portal da Transparência e Tesouro Transparente",
  },
  {
    caminho: "/data/v2/cotas/resumo.json",
    titulo: "Cota parlamentar",
    descricao: "Gastos de deputados e senadores com a cota para o exercício do mandato.",
    fonte: "Câmara dos Deputados e Senado Federal",
  },
  {
    caminho: "/data/v2/sinais/limite/resumo.json",
    titulo: "Contratos perto do limite de dispensa",
    descricao:
      "Contratos logo abaixo do valor que dispensa licitação e em série com o mesmo fornecedor.",
    fonte: "PNCP",
  },
  {
    caminho: "/data/v2/mapa/municipios.json",
    titulo: "Contornos do mapa",
    descricao: "Contornos das cidades e dos estados, já projetados como caminhos SVG.",
    fonte: "IBGE, malha municipal",
  },
] as const;

function DadosAbertosPage() {
  const { source, retry } = useObservaDataSource();
  const { data: municipios } = useMunicipiosData();
  const [cidade, setCidade] = useState("");
  const comCodigo = municipios.filter((m) => /^\d{7}$/.test(m.id));
  const escolhida = comCodigo.find((m) => m.id === cidade);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Baixar os dados"
        description="Tudo o que aparece no site vem de arquivos abertos, atualizados todo mês a partir de fontes oficiais. Use à vontade, citando o Bem-te-vi e as fontes (licença CC BY 4.0). Relatórios em PDF e planilhas CSV ainda estão nos planos."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={`${REPO_URL}/blob/main/LICENSE-DADOS.md`} target="_blank" rel="noreferrer">
              Licença dos dados
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      <SectionHeading
        title="Uma cidade"
        description="Série histórica e indicadores de uma cidade"
      />
      <Card className="-mt-2 flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
        <MunicipioPicker
          municipios={comCodigo}
          value={cidade}
          onChange={setCidade}
          placeholder="Escolha uma cidade"
          className="w-full md:w-72"
        />
        {escolhida ? (
          <Button asChild size="sm">
            <a href={`/data/v2/municipios/${escolhida.id}.json`} download>
              <Download className="h-3.5 w-3.5" />
              {escolhida.nome} ({escolhida.uf}) em JSON
            </a>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            Endereço de cada cidade: {SITE_URL}/data/v2/municipios/
            <span className="font-medium text-foreground">código-do-IBGE</span>.json
          </p>
        )}
      </Card>

      <SectionHeading title="O país inteiro" description="Arquivos JSON com todas as cidades" />
      <div className="-mt-2 grid gap-4 md:grid-cols-2">
        {ARQUIVOS.map((arquivo) => (
          <Card key={arquivo.caminho} className="flex flex-col gap-3 p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                <FileJson className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold leading-snug">
                  {arquivo.titulo}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">{arquivo.descricao}</p>
                <p className="mt-1 text-xs text-muted-foreground">Fonte: {arquivo.fonte}</p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="mt-auto self-start">
              <a href={arquivo.caminho} download>
                <Download className="h-3.5 w-3.5" />
                {arquivo.caminho.split("/").slice(3).join("/")}
              </a>
            </Button>
          </Card>
        ))}
      </div>
      <SourceNote title="Reprodutibilidade e código aberto">
        O código que gera esses arquivos (ETL em Python) está no{" "}
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-primary underline underline-offset-2"
        >
          repositório do projeto
        </a>
        . Todos os arquivos usam licença CC BY 4.0.
      </SourceNote>
    </div>
  );
}
