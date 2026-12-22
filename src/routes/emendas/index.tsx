import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Building2, HandCoins, Info, Users, Zap } from "lucide-react";

import { DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { ExportCsvButton } from "@/components/export-csv-button";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import { SearchInput } from "@/components/search-input";
import { SegmentedControl } from "@/components/segmented-control";
import { SourceNote } from "@/components/source-note";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useEmendasResumo } from "@/hooks/use-observa-data";
import { baixarCsv } from "@/lib/csv";
import { formatNum, formatReais, normalizeSearch } from "@/lib/format";

export const Route = createFileRoute("/emendas/")({
  head: () => ({
    meta: [
      { title: "Quem mais mandou emendas para as prefeituras — Bem-te-vi" },
      {
        name: "description",
        content:
          "Ranking dos deputados, senadores, bancadas e comissões que mais mandaram dinheiro de emendas parlamentares para as prefeituras, ano a ano, com dados do Portal da Transparência.",
      },
    ],
  }),
  component: EmendasPage,
});

type Tipo = "parlamentar" | "bancada" | "comissao";
type Linha = [string, string, number, number, number];

const TIPOS: Record<Tipo, { rotulo: string; coluna: string; explicacao: string }> = {
  parlamentar: {
    rotulo: "Deputados e senadores",
    coluna: "Deputado(a) ou senador(a)",
    explicacao:
      "Emendas individuais: cada deputado e senador tem uma cota por ano e escolhe para onde vai o dinheiro. A cota de cada senador é maior que a de cada deputado (o Senado divide a sua parte entre bem menos gente), por isso senadores costumam aparecer no topo.",
  },
  bancada: {
    rotulo: "Bancadas",
    coluna: "Bancada estadual",
    explicacao:
      "Emendas de bancada: os deputados e senadores de cada estado decidem juntos. A fonte não diz qual parlamentar indicou cada uma.",
  },
  comissao: {
    rotulo: "Comissões",
    coluna: "Comissão",
    explicacao:
      "Emendas de comissão: aprovadas por comissões da Câmara e do Senado. A fonte não diz qual parlamentar indicou cada uma.",
  },
};

const POR_PAGINA = 25;

function Nome({ linha }: { linha: Linha }) {
  return (
    <Link
      to="/emendas/$codigo"
      params={{ codigo: linha[0] }}
      className="break-words text-primary underline-offset-4 hover:underline"
    >
      {linha[1]}
    </Link>
  );
}

function Ranking({
  linhas,
  coluna,
}: {
  linhas: Array<{ pos: number; linha: Linha }>;
  coluna: string;
}) {
  const { atual, total, visiveis, setPagina } = usePaginacao(linhas, POR_PAGINA);
  if (!linhas.length) {
    return <Card className="p-6 text-sm text-muted-foreground">Ninguém nesta lista.</Card>;
  }
  return (
    <Card className="overflow-hidden p-0">
      <ol className="divide-y divide-border md:hidden">
        {visiveis.map(({ pos, linha }) => (
          <li key={linha[0]} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-baseline gap-2 text-[0.9375rem] font-medium">
              <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">{pos}</span>
              <span className="min-w-0 flex-1">
                <Nome linha={linha} />
              </span>
              <span className="font-numeric shrink-0 text-sm font-bold">
                {formatReais(linha[2])}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 pl-8 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Emenda Pix</dt>
                <dd className="tabular-nums">{formatReais(linha[3])}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Cidades</dt>
                <dd className="tabular-nums">{formatNum(linha[4])}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ol>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-xs">#</TableHead>
              <TableHead className="text-xs">{coluna}</TableHead>
              <TableHead className="text-right text-xs">Pago às prefeituras</TableHead>
              <TableHead className="text-right text-xs">Emenda Pix</TableHead>
              <TableHead className="text-right text-xs">Cidades</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiveis.map(({ pos, linha }) => (
              <TableRow key={linha[0]} className="hover:bg-muted/40">
                <TableCell className="tabular-nums text-muted-foreground">{pos}</TableCell>
                <TableCell className="font-medium">
                  <Nome linha={linha} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatReais(linha[2])}</TableCell>
                <TableCell className="text-right tabular-nums">{formatReais(linha[3])}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNum(linha[4])}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Paginacao
        atual={atual}
        total={total}
        quantidade={linhas.length}
        rotulo="autores"
        onChange={setPagina}
      />
    </Card>
  );
}

function EmendasPage() {
  const { data, disponivel, error, isLoading, retry } = useEmendasResumo();
  const anoAtual = new Date().getFullYear();
  const anoPadrao = data?.anos.filter((a) => a < anoAtual).at(-1) ?? data?.anos.at(-1);
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Tipo>("parlamentar");
  const [busca, setBusca] = useState("");
  const ano = anoEscolhido ?? (anoPadrao ? String(anoPadrao) : "todos");

  const linhas = useMemo(() => {
    const lista = (data?.ranking[ano]?.[tipo] ?? []) as Linha[];
    const todas = lista.map((linha, i) => ({ pos: i + 1, linha }));
    const q = normalizeSearch(busca.trim());
    return q ? todas.filter(({ linha }) => normalizeSearch(linha[1]).includes(q)) : todas;
  }, [data, ano, tipo, busca]);

  const t = data?.totais[ano];
  const periodo =
    ano === "todos" && data ? `de ${data.anos[0]} a ${data.anos.at(-1)}` : `em ${ano}`;
  const parcial = ano !== "todos" && Number(ano) >= anoAtual;

  const exportarCsv = () => {
    baixarCsv(
      `bemtevi-emendas-${tipo}-${ano}.csv`,
      [
        { header: "Posição", value: (r) => r.pos },
        { header: TIPOS[tipo].coluna, value: (r) => r.linha[1] },
        { header: "Pago às prefeituras (R$)", value: (r) => Number(r.linha[2].toFixed(2)) },
        { header: "Emenda Pix (R$)", value: (r) => Number(r.linha[3].toFixed(2)) },
        { header: "Cidades beneficiadas", value: (r) => r.linha[4] },
        { header: "Período", value: () => ano },
      ],
      linhas,
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quem mais mandou emendas para as prefeituras"
        description="Deputados, senadores, bancadas e comissões que mais mandaram dinheiro de emendas parlamentares para as cidades, com dados do Portal da Transparência."
        actions={
          data && t ? (
            <ExportCsvButton
              onClick={exportarCsv}
              count={linhas.length}
              disabled={linhas.length === 0}
            />
          ) : undefined
        }
      />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar as emendas."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && !data && (
        <EmptyState
          title="Emendas por autor ainda não publicadas"
          description="Elas chegam na próxima atualização da base pública."
        />
      )}

      {data && t && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="flex gap-2 text-sm text-muted-foreground">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Indicar emendas faz parte do mandato: o ranking mostra para onde o dinheiro foi, não
              aponta irregularidade. Entram só os pagamentos à prefeitura e aos fundos municipais,
              pelo ano em que o dinheiro foi pago.
            </p>
            <Select value={ano} onValueChange={setAno}>
              <SelectTrigger className="h-10 w-full md:w-48" aria-label="Escolher o ano">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[...data.anos].reverse().map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                    {a >= anoAtual ? " (parcial)" : ""}
                  </SelectItem>
                ))}
                <SelectItem value="todos">
                  Todos ({data.anos[0]}–{data.anos.at(-1)})
                </SelectItem>
              </SelectContent>
            </Select>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label={`Pago às prefeituras ${periodo}${parcial ? " (até agora)" : ""}`}
              value={formatReais(t.total ?? 0)}
              hint={`${formatNum(t.municipios)} cidades receberam`}
              icon={HandCoins}
            />
            <KpiCard
              label="Emendas individuais de deputados e senadores"
              value={formatReais(t.parlamentar ?? 0)}
              hint={`${formatNum(data.ranking[ano]?.parlamentar?.length ?? 0)} mandaram`}
              icon={Users}
            />
            <KpiCard
              label="De bancadas e comissões"
              value={formatReais((t.bancada ?? 0) + (t.comissao ?? 0))}
              hint={
                (t.relator ?? 0) > 0
                  ? `e ${formatReais(t.relator ?? 0)} de emendas de relator`
                  : undefined
              }
              icon={Building2}
            />
            <KpiCard
              label='Como "emenda Pix"'
              value={formatReais(t.pix ?? 0)}
              hint="cai direto no caixa, sem convênio"
              icon={Zap}
            />
          </div>

          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <SegmentedControl
              value={tipo}
              onChange={setTipo}
              ariaLabel="Tipo de autor"
              options={(Object.keys(TIPOS) as Tipo[]).map((k) => ({
                value: k,
                label: TIPOS[k].rotulo,
              }))}
            />
            <SearchInput
              value={busca}
              onChange={setBusca}
              placeholder="Buscar pelo nome…"
              ariaLabel="Buscar pelo nome"
              className="w-full md:w-64"
            />
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">{TIPOS[tipo].explicacao}</p>

          <Ranking key={`${ano}-${tipo}`} linhas={linhas} coluna={TIPOS[tipo].coluna} />

          <SourceNote title="Fonte e notas">
            <a
              href={data.fonteUrl}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              {data.fonte}
            </a>
            , atualizado em {new Date(`${data.atualizado}T12:00:00`).toLocaleDateString("pt-BR")}.
            Pagamentos a empresas, entidades e governos estaduais ficam de fora. Emendas de relator
            (2020–2022) e emendas sem autor informado não entram no ranking, mas entram no total. Os
            valores da página “Quem financia” vêm do Tesouro Transparente e podem ser diferentes.
          </SourceNote>
        </>
      )}
    </div>
  );
}
