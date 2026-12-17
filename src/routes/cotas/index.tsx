import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Flag, Info, Landmark, Receipt, Users } from "lucide-react";

import { DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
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
import { useCotasResumo } from "@/hooks/use-observa-data";
import type { Casa, LinhaRankingCota } from "@/lib/api/contracts-cotas";
import { contagem, formatNum, formatReais, normalizeSearch } from "@/lib/format";

export const Route = createFileRoute("/cotas/")({
  head: () => ({
    meta: [
      { title: "Quanto cada deputado e senador gasta da cota parlamentar — Bem-te-vi" },
      {
        name: "description",
        content:
          "Gasto da cota parlamentar de cada deputado federal e senador, nota por nota, com dados oficiais da Câmara e do Senado e sinais para conferir.",
      },
    ],
  }),
  component: CotasPage,
});

const POR_PAGINA = 25;
const TODAS = "todas";

function Nome({ linha }: { linha: LinhaRankingCota }) {
  return (
    <Link
      to="/cotas/$chave"
      params={{ chave: `${linha[0]}-${linha[1]}` }}
      className="break-words text-primary underline-offset-4 hover:underline"
    >
      {linha[2]}
    </Link>
  );
}

function Sinais({ n }: { n: number }) {
  if (!n) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
      <Flag aria-hidden className="h-3 w-3" />
      {n}
    </span>
  );
}

function Ranking({ linhas }: { linhas: Array<{ pos: number; linha: LinhaRankingCota }> }) {
  const { atual, total, visiveis, setPagina } = usePaginacao(linhas, POR_PAGINA);
  if (!linhas.length) {
    return <Card className="p-6 text-sm text-muted-foreground">Ninguém nesta lista.</Card>;
  }
  return (
    <Card className="overflow-hidden p-0">
      <ol className="divide-y divide-border md:hidden">
        {visiveis.map(({ pos, linha }) => (
          <li key={linha[0] + linha[1]} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-baseline gap-2 text-[0.9375rem] font-medium">
              <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">{pos}</span>
              <span className="min-w-0 flex-1">
                <Nome linha={linha} />
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                  {[linha[3], linha[4]].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="font-numeric shrink-0 text-sm font-bold">
                {formatReais(linha[5])}
              </span>
            </div>
            <div className="flex gap-4 pl-8 text-sm text-muted-foreground">
              <span>{contagem(linha[6], "nota", "notas")}</span>
              {linha[7] > 0 && <Sinais n={linha[7]} />}
            </div>
          </li>
        ))}
      </ol>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-xs">#</TableHead>
              <TableHead className="text-xs">Parlamentar</TableHead>
              <TableHead className="text-xs">Partido</TableHead>
              <TableHead className="text-xs">UF</TableHead>
              <TableHead className="text-right text-xs">Gasto da cota</TableHead>
              <TableHead className="text-right text-xs">Notas</TableHead>
              <TableHead className="text-right text-xs">Sinais para conferir</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiveis.map(({ pos, linha }) => (
              <TableRow key={linha[0] + linha[1]} className="hover:bg-muted/40">
                <TableCell className="tabular-nums text-muted-foreground">{pos}</TableCell>
                <TableCell className="font-medium">
                  <Nome linha={linha} />
                </TableCell>
                <TableCell>{linha[3] ?? "—"}</TableCell>
                <TableCell>{linha[4] ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{formatReais(linha[5])}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNum(linha[6])}</TableCell>
                <TableCell className="text-right">
                  <Sinais n={linha[7]} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Paginacao
        atual={atual}
        total={total}
        quantidade={linhas.length}
        rotulo="parlamentares"
        onChange={setPagina}
      />
    </Card>
  );
}

function CotasPage() {
  const { data, error, isLoading, retry } = useCotasResumo();
  const anoAtual = new Date().getFullYear();
  const anoPadrao = data?.anos.filter((a) => a < anoAtual).at(-1) ?? data?.anos.at(-1);
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const [casa, setCasa] = useState<Casa>("camara");
  const [uf, setUf] = useState<string>(TODAS);
  const [busca, setBusca] = useState("");
  const ano = anoEscolhido ?? (anoPadrao ? String(anoPadrao) : "");

  const daCasa = useMemo(
    () => (data?.ranking[ano] ?? []).filter((l) => l[0] === casa),
    [data, ano, casa],
  );
  const ufs = useMemo(
    () => [...new Set(daCasa.map((l) => l[4]).filter((u): u is string => Boolean(u)))].sort(),
    [daCasa],
  );
  const linhas = useMemo(() => {
    const q = normalizeSearch(busca.trim());
    return daCasa
      .filter((l) => uf === TODAS || l[4] === uf)
      .map((linha, i) => ({ pos: i + 1, linha }))
      .filter(({ linha }) => !q || normalizeSearch(`${linha[2]} ${linha[3] ?? ""}`).includes(q));
  }, [daCasa, uf, busca]);

  const t = data?.totais[ano];
  const parcial = Number(ano) >= anoAtual;
  const comSinal = daCasa.filter((l) => l[7] > 0).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quanto cada deputado e senador gasta da cota"
        description="A cota parlamentar paga aluguel de escritório, combustível, passagens, divulgação e outras despesas do mandato. Aqui está o gasto de cada um, nota por nota, com dados oficiais da Câmara e do Senado."
      />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar"
          description="Não foi possível carregar a cota parlamentar."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && !data && (
        <EmptyState
          title="Cota parlamentar ainda não publicada"
          description="Ela chega na próxima atualização da base pública."
        />
      )}

      {data && t && (
        <>
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <p className="flex gap-2 text-sm text-muted-foreground">
              <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Usar a cota é direito do mandato e gastar muito não é irregular. Os sinais apontam
              notas que vale a pena conferir no documento oficial; não são acusação.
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
              </SelectContent>
            </Select>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label={`Deputados federais em ${ano}${parcial ? " (até agora)" : ""}`}
              value={formatReais(t.camara.total)}
              hint={`${formatNum(t.camara.notas)} notas`}
              icon={Landmark}
            />
            <KpiCard
              label={`Senadores em ${ano}${parcial ? " (até agora)" : ""}`}
              value={formatReais(t.senado.total)}
              hint={`${formatNum(t.senado.notas)} notas`}
              icon={Users}
            />
            <KpiCard
              label="Lideranças partidárias da Câmara"
              value={formatReais(t.camara.liderancas)}
              hint="fora do ranking: não é gasto de um deputado"
              icon={Receipt}
            />
            <KpiCard
              label="Parlamentares com sinal para conferir"
              value={formatNum(comSinal)}
              hint={`de ${formatNum(daCasa.length)} ${casa === "camara" ? "deputados" : "senadores"}`}
              icon={Flag}
            />
          </div>

          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <SegmentedControl
              value={casa}
              onChange={(c) => {
                setCasa(c);
                setUf(TODAS);
              }}
              ariaLabel="Casa"
              options={[
                { value: "camara", label: "Deputados federais" },
                { value: "senado", label: "Senadores" },
              ]}
            />
            <div className="flex flex-col gap-2 md:flex-row">
              <Select value={uf} onValueChange={setUf}>
                <SelectTrigger className="h-10 w-full md:w-36" aria-label="Filtrar por UF">
                  <SelectValue placeholder="UF" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas as UFs</SelectItem>
                  {ufs.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <SearchInput
                value={busca}
                onChange={setBusca}
                placeholder="Buscar pelo nome ou partido…"
                ariaLabel="Buscar pelo nome ou partido"
                className="w-full md:w-64"
              />
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            O valor da cota muda conforme o estado: quem mora longe de Brasília tem cota maior
            porque gasta mais com passagens. Para comparar de forma justa, filtre pela UF.
          </p>

          <Ranking key={`${ano}-${casa}-${uf}`} linhas={linhas} />

          <SourceNote title="Fontes e notas">
            <a
              href={data.fontes.camara.url}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              {data.fontes.camara.nome}
            </a>{" "}
            e{" "}
            <a
              href={data.fontes.senado.url}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              {data.fontes.senado.nome}
            </a>
            ; situação dos CNPJs pela Receita Federal{data.receita ? ` (${data.receita})` : ""}.
            Atualizado em {new Date(`${data.atualizado}T12:00:00`).toLocaleDateString("pt-BR")}. O
            ano é o da competência informada pela Casa. Valores líquidos: devoluções e compensações
            de passagens entram com sinal negativo.
          </SourceNote>
        </>
      )}
    </div>
  );
}
