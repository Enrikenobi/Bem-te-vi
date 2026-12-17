import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { useMemo, useState } from "react";
import { Building2, FileSignature, Info, Landmark } from "lucide-react";

import { BuscaContratos } from "@/components/contratos/busca-contratos";
import { TabelaMunicipios, type ColunaMunicipio } from "@/components/contas/tabela-municipios";
import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import { SegmentedControl } from "@/components/segmented-control";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useContratosNacionalData, useMunicipalFinanceData } from "@/hooks/use-observa-data";
import type { ContratosNacional } from "@/lib/api/contracts-v2";
import { formatarDocumento } from "@/lib/contratos-pncp";
import { formatNum, formatReais } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/contratos")({
  head: () => ({
    meta: [
      { title: "Com quem as prefeituras fecham contratos — Bem-te-vi" },
      {
        name: "description",
        content:
          "Contratos das prefeituras publicados no PNCP: as empresas com mais valor contratado e as cidades em que poucos fornecedores levam quase tudo.",
      },
    ],
  }),
  validateSearch: z.object({
    busca: z.string().max(120).optional().catch(undefined),
    uf: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .catch(undefined),
    pagina: z.coerce.number().int().min(1).max(100).optional().catch(undefined),
    ano: z.coerce.number().int().min(2021).max(2100).optional().catch(undefined),
  }),
  component: ContratosPage,
});

type Lista = "fornecedores" | "concentracao" | "total";

const mi = (v: number) => formatReais(v * 1e6);
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
/** Só entra no ranking de concentração quem contratou pelo menos isso no ano (R$ mi). */
const MINIMO_CONCENTRACAO = 5;

function FornecedoresNacionais({ nacional }: { nacional: ContratosNacional }) {
  const { atual, total, inicio, visiveis, setPagina } = usePaginacao(nacional.fornecedores, 20);
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {visiveis.map((f, i) => (
          <li key={f.ni}>
            <Card className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {inicio + i + 1}. {f.nome}
                </span>
                <span className="font-numeric text-lg font-bold text-primary">
                  {formatReais(f.valor)}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                CNPJ {formatarDocumento(f.ni)} · {formatNum(f.quantidade)} contratos com{" "}
                {formatNum(f.municipios)} {f.municipios === 1 ? "prefeitura" : "prefeituras"}
              </p>
              <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                <span className="text-muted-foreground">Principais:</span>
                {f.principais.map(([codigo, nome, uf]) => (
                  <Link
                    key={codigo}
                    to="/municipios/$id"
                    params={{ id: municipioPathParam({ id: codigo, nome }) }}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {nome}/{uf}
                  </Link>
                ))}
              </p>
            </Card>
          </li>
        ))}
      </ol>
      <Paginacao
        atual={atual}
        total={total}
        quantidade={nacional.fornecedores.length}
        rotulo="fornecedores"
        onChange={setPagina}
      />
    </div>
  );
}

function ContratosPage() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  // Os resumos de contratos só saem no índice mais recente: o seletor de ano fiscal não vale aqui.
  const { data, error, isLoading, retry, source } = useMunicipalFinanceData({ maisRecente: true });
  const { nacional, isLoading: carregandoNacional } = useContratosNacionalData();
  const [lista, setLista] = useState<Lista>("fornecedores");
  const [uf, setUf] = useState("todas");

  const comContratos = useMemo(
    () => data.municipios.filter((m) => (m.contratosValor ?? 0) > 0),
    [data.municipios],
  );
  const ufs = useMemo(
    () => Array.from(new Set(comContratos.map((m) => m.uf))).sort(),
    [comContratos],
  );
  const recorte = useMemo(
    () => (uf === "todas" ? comContratos : comContratos.filter((m) => m.uf === uf)),
    [comContratos, uf],
  );
  const total = recorte.reduce((s, m) => s + (m.contratosValor ?? 0), 0);
  const metadeUmFornecedor = recorte.filter(
    (m) => (m.contratosValor ?? 0) >= MINIMO_CONCENTRACAO && (m.contratosTop1 ?? 0) >= 50,
  ).length;

  const colunas: Record<Exclude<Lista, "fornecedores">, ColunaMunicipio[]> = {
    concentracao: [
      {
        titulo: "Maior fornecedor",
        alinhar: "direita",
        num: (m) => m.contratosTop1 ?? null,
        valor: (m) => pct(m.contratosTop1 ?? 0),
      },
      {
        titulo: "Contratos no ano",
        alinhar: "direita",
        num: (m) => m.contratosValor ?? null,
        valor: (m) => mi(m.contratosValor ?? 0),
      },
    ],
    total: [
      {
        titulo: "Contratos no ano",
        alinhar: "direita",
        num: (m) => m.contratosValor ?? null,
        valor: (m) => mi(m.contratosValor ?? 0),
      },
      {
        titulo: "Por habitante",
        alinhar: "direita",
        num: (m) => (m.contratosValor ?? 0) / Math.max(1, m.populacao),
        valor: (m) => formatReais(((m.contratosValor ?? 0) * 1e6) / Math.max(1, m.populacao)),
      },
      {
        titulo: "Maior fornecedor",
        alinhar: "direita",
        num: (m) => m.contratosTop1 ?? null,
        valor: (m) => pct(m.contratosTop1 ?? 0),
      },
    ],
  };
  const linhas = {
    concentracao: recorte
      .filter((m) => (m.contratosValor ?? 0) >= MINIMO_CONCENTRACAO && m.contratosTop1 != null)
      .sort((a, b) => (b.contratosTop1 ?? 0) - (a.contratosTop1 ?? 0)),
    total: [...recorte].sort((a, b) => (b.contratosValor ?? 0) - (a.contratosValor ?? 0)),
  };
  const explicacao: Record<Lista, string> = {
    fornecedores:
      "Empresas com mais valor contratado por prefeituras no ano, somando todos os municípios. É valor de contrato publicado, não pagamento. Pessoas físicas ficam de fora desta lista.",
    concentracao: `Cidades em que o maior fornecedor levou a maior parte do dinheiro dos contratos. Só entram prefeituras com pelo menos R$ ${MINIMO_CONCENTRACAO} milhões em contratos no ano. Concentração alta não prova irregularidade, mas merece um olhar: pode ser obra grande, consórcio ou pouca concorrência.`,
    total:
      "Soma do valor dos contratos que a prefeitura publicou no PNCP no ano. Contrato de vários anos (concessão, aluguel, coleta de lixo) entra com o valor total de uma vez.",
  };

  const carregando = isLoading || carregandoNacional;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Com quem as prefeituras fecham contratos"
        description="Contratos publicados pelas prefeituras no Portal Nacional de Contratações Públicas (PNCP). Os valores são o que foi contratado, não o que já foi pago."
      />
      <DataFreshness source={source} onRetry={retry} />
      <BuscaContratos
        params={busca}
        onChange={(search) =>
          navigate({ search, replace: !search.busca || search.busca === busca.busca })
        }
      />

      {carregando && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar os dados."
          onRetry={retry}
        />
      )}
      {!carregando && !error && (!nacional || comContratos.length === 0) && (
        <EmptyState
          title="Contratos ainda não publicados"
          description="Os contratos do PNCP chegam na próxima atualização da base pública. Enquanto isso, veja quanto as prefeituras gastam com shows."
        />
      )}

      {!carregando && !error && nacional && comContratos.length > 0 && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="flex gap-2 text-sm text-muted-foreground">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Rankings abaixo: contratos publicados no PNCP em {nacional.ano} (a busca acima cobre
              todos os anos carregados). Valor contratado não é pagamento: contrato de vários anos
              entra com o valor total. Cidades com até 20 mil habitantes têm até 2027 para publicar
              tudo lá. Contrato acima de 20% da receita do ano da prefeitura (fora concessões e
              PPPs), ou show acima de R$ 5 milhões, fica marcado como "valor fora do padrão" e fora
              das somas: quase sempre é erro de digitação no PNCP.
            </p>
            {lista !== "fornecedores" && (
              <Select value={uf} onValueChange={setUf}>
                <SelectTrigger
                  className="h-10 w-full md:h-9 md:w-44"
                  aria-label="Filtrar por estado"
                >
                  <SelectValue placeholder="UF" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Brasil inteiro</SelectItem>
                  {ufs.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KpiCard
              label={`Valor contratado por prefeituras em ${nacional.ano}`}
              value={mi(total)}
              icon={FileSignature}
            />
            <KpiCard
              label="Prefeituras que publicaram contratos"
              value={formatNum(recorte.length)}
              icon={Landmark}
            />
            <KpiCard
              label="Metade do dinheiro com um só fornecedor"
              value={formatNum(metadeUmFornecedor)}
              hint={`prefeituras com pelo menos R$ ${MINIMO_CONCENTRACAO} mi em contratos`}
              icon={Building2}
            />
          </div>

          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel="Escolha a lista"
              value={lista}
              onChange={setLista}
              options={[
                { value: "fornecedores", label: "Quem mais recebe" },
                { value: "concentracao", label: "Mais concentradas" },
                { value: "total", label: "Maior gasto" },
              ]}
              className="self-start"
            />
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              {explicacao[lista]}
            </p>
            {lista === "fornecedores" ? (
              <FornecedoresNacionais nacional={nacional} />
            ) : (
              <TabelaMunicipios
                key={`${lista}-${uf}`}
                linhas={linhas[lista]}
                colunas={colunas[lista]}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
