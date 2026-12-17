import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Flag,
  Info,
  Landmark,
  Receipt,
  Users,
  X,
} from "lucide-react";

import { UF_NOME } from "@/components/brazil-map";
import { DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { ExportCsvButton } from "@/components/export-csv-button";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import { SearchInput } from "@/components/search-input";
import { SegmentedControl } from "@/components/segmented-control";
import { SourceNote } from "@/components/source-note";
import { Button } from "@/components/ui/button";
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
import { baixarCsv } from "@/lib/csv";
import { contagem, formatNum, formatReais, normalizeSearch } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cotas/")({
  head: () => ({
    meta: [
      { title: "Quanto cada deputado e senador gasta da cota parlamentar — Bem-te-vi" },
      {
        name: "description",
        content:
          "Gasto da cota parlamentar de cada deputado federal e senador, nota por nota, com dados oficiais da Câmara e do Senado, agrupamentos por partido e UF e sinais para conferir.",
      },
    ],
  }),
  component: CotasPage,
});

const POR_PAGINA = 25;
const TODAS = "todas";
const TODOS = "todos";

type Visao = "parlamentares" | "partidos" | "ufs";
type CampoOrdem = "total" | "notas" | "sinais";
type Ordem = { campo: CampoOrdem; desc: boolean };

type GrupoAgregado = {
  chave: string;
  rotulo: string;
  parlamentares: number;
  total: number;
  media: number;
  notas: number;
  sinais: number;
  comSinal: number;
};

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

function ColunaOrdenavel({
  campo,
  titulo,
  ordem,
  onOrdenar,
}: {
  campo: CampoOrdem;
  titulo: string;
  ordem: Ordem;
  onOrdenar: (campo: CampoOrdem) => void;
}) {
  const ativo = ordem.campo === campo;
  const Icone = !ativo ? ArrowUpDown : ordem.desc ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      onClick={() => onOrdenar(campo)}
      className={cn(
        "inline-flex cursor-pointer flex-row-reverse items-center gap-1 transition-colors hover:text-foreground",
        ativo && "text-foreground",
      )}
      aria-label={`Ordenar por ${titulo}${ativo ? (ordem.desc ? ", do maior para o menor" : ", do menor para o maior") : ""}`}
    >
      {titulo}
      <Icone aria-hidden className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

function ariaSort(ordem: Ordem, campo: CampoOrdem) {
  if (ordem.campo !== campo) return "none" as const;
  return ordem.desc ? ("descending" as const) : ("ascending" as const);
}

function Ranking({
  linhas,
  ordem,
  onOrdenar,
  onMudarOrdemMobile,
}: {
  linhas: Array<{ pos: number; linha: LinhaRankingCota }>;
  ordem: Ordem;
  onOrdenar: (campo: CampoOrdem) => void;
  onMudarOrdemMobile: (ordem: Ordem) => void;
}) {
  const { atual, total, visiveis, setPagina } = usePaginacao(linhas, POR_PAGINA);
  if (!linhas.length) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Nenhum parlamentar encontrado com os filtros selecionados.
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground md:hidden">
        <label htmlFor="ordem-cotas-mobile">Ordenar por</label>
        <select
          id="ordem-cotas-mobile"
          className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm text-foreground"
          value={`${ordem.campo}|${ordem.desc ? "d" : "a"}`}
          onChange={(e) => {
            const [campo, dir] = e.target.value.split("|") as [CampoOrdem, "d" | "a"];
            onMudarOrdemMobile({ campo, desc: dir === "d" });
          }}
        >
          <option value="total|d">Gasto da cota: maior primeiro</option>
          <option value="total|a">Gasto da cota: menor primeiro</option>
          <option value="notas|d">Notas: maior primeiro</option>
          <option value="sinais|d">Sinais para conferir: maior primeiro</option>
        </select>
      </div>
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
              <TableHead className="text-right text-xs" aria-sort={ariaSort(ordem, "total")}>
                <ColunaOrdenavel
                  campo="total"
                  titulo="Gasto da cota"
                  ordem={ordem}
                  onOrdenar={onOrdenar}
                />
              </TableHead>
              <TableHead className="text-right text-xs" aria-sort={ariaSort(ordem, "notas")}>
                <ColunaOrdenavel campo="notas" titulo="Notas" ordem={ordem} onOrdenar={onOrdenar} />
              </TableHead>
              <TableHead className="text-right text-xs" aria-sort={ariaSort(ordem, "sinais")}>
                <ColunaOrdenavel
                  campo="sinais"
                  titulo="Sinais para conferir"
                  ordem={ordem}
                  onOrdenar={onOrdenar}
                />
              </TableHead>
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

function TabelaAgregada({
  grupos,
  tituloColuna,
  destacarMedia = false,
  onSelecionar,
}: {
  grupos: GrupoAgregado[];
  tituloColuna: string;
  destacarMedia?: boolean;
  onSelecionar: (chave: string) => void;
}) {
  const maiorMetrica = Math.max(...grupos.map((g) => (destacarMedia ? g.media : g.total)), 1);

  if (!grupos.length) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Nenhum dado disponível para agrupar neste recorte.
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <ol className="divide-y divide-border md:hidden">
        {grupos.map((g, i) => {
          const pct = Math.max(2, ((destacarMedia ? g.media : g.total) / maiorMetrica) * 100);
          return (
            <li key={g.chave} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex items-baseline gap-2">
                <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onSelecionar(g.chave)}
                  className="min-w-0 flex-1 cursor-pointer text-left text-[0.9375rem] font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {g.rotulo}
                </button>
                <span className="font-numeric shrink-0 text-sm font-bold">
                  {formatReais(destacarMedia ? g.media : g.total)}
                </span>
              </div>
              <div className="ml-8 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-primary/85" style={{ width: `${pct}%` }} />
              </div>
              <dl className="grid grid-cols-3 gap-2 pl-8 text-xs">
                <div>
                  <dt className="text-muted-foreground">Parlamentares</dt>
                  <dd className="tabular-nums">{formatNum(g.parlamentares)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {destacarMedia ? "Total" : "Média / parl."}
                  </dt>
                  <dd className="tabular-nums">{formatReais(destacarMedia ? g.total : g.media)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Sinais</dt>
                  <dd className="tabular-nums">{g.sinais > 0 ? formatNum(g.sinais) : "—"}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>

      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-xs">#</TableHead>
              <TableHead className="text-xs">{tituloColuna}</TableHead>
              <TableHead className="text-right text-xs">Parlamentares</TableHead>
              <TableHead className="text-right text-xs">Média por parlamentar</TableHead>
              <TableHead className="text-right text-xs">Total gasto</TableHead>
              <TableHead className="text-right text-xs">Notas</TableHead>
              <TableHead className="text-right text-xs">Sinais</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {grupos.map((g, i) => {
              const pct = Math.max(2, ((destacarMedia ? g.media : g.total) / maiorMetrica) * 100);
              return (
                <TableRow key={g.chave} className="hover:bg-muted/40">
                  <TableCell className="tabular-nums text-muted-foreground">{i + 1}</TableCell>
                  <TableCell className="min-w-[200px] font-medium">
                    <button
                      type="button"
                      onClick={() => onSelecionar(g.chave)}
                      className="cursor-pointer text-left text-primary underline-offset-4 hover:underline"
                    >
                      {g.rotulo}
                    </button>
                    <div className="mt-1 h-1.5 max-w-[180px] overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/80"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNum(g.parlamentares)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      destacarMedia && "font-semibold text-primary",
                    )}
                  >
                    {formatReais(g.media)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      !destacarMedia && "font-semibold text-primary",
                    )}
                  >
                    {formatReais(g.total)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatNum(g.notas)}</TableCell>
                  <TableCell className="text-right">
                    <Sinais n={g.sinais} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
        Clique em um {tituloColuna.toLowerCase()} para abrir a lista individual filtrada.
      </p>
    </Card>
  );
}

function agrupar(
  linhas: LinhaRankingCota[],
  indice: 3 | 4,
  ordenarPor: "total" | "media",
): GrupoAgregado[] {
  const mapa = new Map<
    string,
    { parlamentares: number; total: number; notas: number; sinais: number; comSinal: number }
  >();
  for (const l of linhas) {
    const chave = l[indice] || "Sem informação";
    const atual = mapa.get(chave) ?? {
      parlamentares: 0,
      total: 0,
      notas: 0,
      sinais: 0,
      comSinal: 0,
    };
    atual.parlamentares += 1;
    atual.total += l[5];
    atual.notas += l[6];
    atual.sinais += l[7];
    if (l[7] > 0) atual.comSinal += 1;
    mapa.set(chave, atual);
  }
  return [...mapa.entries()]
    .map(([chave, v]) => ({
      chave,
      rotulo: indice === 4 && UF_NOME[chave] ? `${UF_NOME[chave]} (${chave})` : chave,
      parlamentares: v.parlamentares,
      total: v.total,
      media: v.parlamentares > 0 ? v.total / v.parlamentares : 0,
      notas: v.notas,
      sinais: v.sinais,
      comSinal: v.comSinal,
    }))
    .sort((a, b) => b[ordenarPor] - a[ordenarPor]);
}

function CotasPage() {
  const { data, error, isLoading, retry } = useCotasResumo();
  const anoAtual = new Date().getFullYear();
  const anoPadrao = data?.anos.filter((a) => a < anoAtual).at(-1) ?? data?.anos.at(-1);
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const [casa, setCasa] = useState<Casa>("camara");
  const [visao, setVisao] = useState<Visao>("parlamentares");
  const [uf, setUf] = useState<string>(TODAS);
  const [partido, setPartido] = useState<string>(TODOS);
  const [soSinais, setSoSinais] = useState(false);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>({ campo: "total", desc: true });
  const ano = anoEscolhido ?? (anoPadrao ? String(anoPadrao) : "");

  const daCasa = useMemo(
    () => (data?.ranking[ano] ?? []).filter((l) => l[0] === casa),
    [data, ano, casa],
  );
  const ufs = useMemo(
    () => [...new Set(daCasa.map((l) => l[4]).filter((u): u is string => Boolean(u)))].sort(),
    [daCasa],
  );
  const partidos = useMemo(
    () =>
      [...new Set(daCasa.map((l) => l[3]).filter((p): p is string => Boolean(p)))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [daCasa],
  );

  const filtradas = useMemo(() => {
    const q = normalizeSearch(busca.trim());
    return daCasa
      .filter((l) => uf === TODAS || l[4] === uf)
      .filter((l) => partido === TODOS || l[3] === partido)
      .filter((l) => !soSinais || l[7] > 0)
      .filter((l) => !q || normalizeSearch(`${l[2]} ${l[3] ?? ""} ${l[4] ?? ""}`).includes(q));
  }, [daCasa, uf, partido, soSinais, busca]);

  const linhas = useMemo(() => {
    const idx = ordem.campo === "total" ? 5 : ordem.campo === "notas" ? 6 : 7;
    const ordenadas = [...filtradas].sort((a, b) => {
      const diff = ordem.desc ? b[idx] - a[idx] : a[idx] - b[idx];
      return diff !== 0 ? diff : b[5] - a[5];
    });
    return ordenadas.map((linha, i) => ({ pos: i + 1, linha }));
  }, [filtradas, ordem]);

  const porPartido = useMemo(() => agrupar(filtradas, 3, "total"), [filtradas]);
  const porUf = useMemo(() => agrupar(filtradas, 4, "media"), [filtradas]);

  const alternarOrdem = (campo: CampoOrdem) =>
    setOrdem((atual) =>
      atual.campo === campo ? { campo, desc: !atual.desc } : { campo, desc: true },
    );

  const limparFiltros = () => {
    setUf(TODAS);
    setPartido(TODOS);
    setSoSinais(false);
    setBusca("");
  };

  const temFiltroAtivo = uf !== TODAS || partido !== TODOS || soSinais || busca.trim().length > 0;
  const totalRecorte = useMemo(() => filtradas.reduce((s, l) => s + l[5], 0), [filtradas]);

  const exportarCsv = () => {
    if (visao === "partidos") {
      baixarCsv(
        `bemtevi-cotas-partidos-${casa}-${ano}.csv`,
        [
          { header: "Partido", value: (g) => g.chave },
          { header: "Parlamentares", value: (g) => g.parlamentares },
          { header: "Total gasto (R$)", value: (g) => Number(g.total.toFixed(2)) },
          { header: "Média por parlamentar (R$)", value: (g) => Number(g.media.toFixed(2)) },
          { header: "Notas", value: (g) => g.notas },
          { header: "Sinais para conferir", value: (g) => g.sinais },
        ],
        porPartido,
      );
      return;
    }
    if (visao === "ufs") {
      baixarCsv(
        `bemtevi-cotas-ufs-${casa}-${ano}.csv`,
        [
          { header: "UF", value: (g) => g.chave },
          { header: "Estado", value: (g) => UF_NOME[g.chave] ?? g.chave },
          { header: "Parlamentares", value: (g) => g.parlamentares },
          { header: "Média por parlamentar (R$)", value: (g) => Number(g.media.toFixed(2)) },
          { header: "Total gasto (R$)", value: (g) => Number(g.total.toFixed(2)) },
          { header: "Notas", value: (g) => g.notas },
          { header: "Sinais para conferir", value: (g) => g.sinais },
        ],
        porUf,
      );
      return;
    }
    baixarCsv(
      `bemtevi-cotas-${casa}-${ano}.csv`,
      [
        { header: "Posição", value: (r) => r.pos },
        { header: "Casa", value: (r) => (r.linha[0] === "camara" ? "Câmara" : "Senado") },
        { header: "Parlamentar", value: (r) => r.linha[2] },
        { header: "Partido", value: (r) => r.linha[3] ?? "" },
        { header: "UF", value: (r) => r.linha[4] ?? "" },
        { header: "Gasto da cota (R$)", value: (r) => Number(r.linha[5].toFixed(2)) },
        { header: "Notas", value: (r) => r.linha[6] },
        { header: "Sinais para conferir", value: (r) => r.linha[7] },
        { header: "Ano", value: () => ano },
      ],
      linhas,
    );
  };

  const t = data?.totais[ano];
  const parcial = Number(ano) >= anoAtual;
  const comSinal = daCasa.filter((l) => l[7] > 0).length;
  const contagemExport =
    visao === "partidos" ? porPartido.length : visao === "ufs" ? porUf.length : linhas.length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quanto cada deputado e senador gasta da cota"
        description="A cota parlamentar paga aluguel de escritório, combustível, passagens, divulgação e outras despesas do mandato. Aqui está o gasto de cada um, nota por nota, com dados oficiais da Câmara e do Senado."
        actions={
          data && t ? (
            <ExportCsvButton
              onClick={exportarCsv}
              count={contagemExport}
              disabled={contagemExport === 0}
            />
          ) : undefined
        }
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
              <SelectTrigger className="h-10 w-full md:h-9 md:w-48" aria-label="Escolher o ano">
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

          <Card className="flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  value={casa}
                  onChange={(c) => {
                    setCasa(c);
                    setUf(TODAS);
                    setPartido(TODOS);
                  }}
                  ariaLabel="Casa"
                  options={[
                    { value: "camara", label: "Deputados federais" },
                    { value: "senado", label: "Senadores" },
                  ]}
                />
                <SegmentedControl
                  value={visao}
                  onChange={setVisao}
                  ariaLabel="Agrupamento"
                  options={[
                    { value: "parlamentares", label: "Parlamentares" },
                    { value: "partidos", label: "Por partido" },
                    { value: "ufs", label: "Por UF" },
                  ]}
                />
              </div>

              <button
                type="button"
                aria-pressed={soSinais}
                onClick={() => setSoSinais((v) => !v)}
                className={cn(
                  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors md:h-9",
                  soSinais
                    ? "border-amber-500/50 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                    : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                <Flag aria-hidden className="h-3.5 w-3.5" />
                Só com sinais ({formatNum(comSinal)})
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
              <SearchInput
                value={busca}
                onChange={setBusca}
                placeholder="Buscar pelo nome, partido ou UF…"
                ariaLabel="Buscar pelo nome, partido ou UF"
                className="sm:col-span-2 lg:flex-1"
              />
              <Select value={partido} onValueChange={setPartido}>
                <SelectTrigger
                  className="h-10 w-full md:h-9 lg:w-44"
                  aria-label="Filtrar por partido"
                >
                  <SelectValue placeholder="Partido" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS}>Todos os partidos</SelectItem>
                  {partidos.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={uf} onValueChange={setUf}>
                <SelectTrigger className="h-10 w-full md:h-9 lg:w-36" aria-label="Filtrar por UF">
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
              {temFiltroAtivo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={limparFiltros}
                  className="h-10 gap-1.5 text-muted-foreground hover:text-foreground sm:col-span-2 md:h-9 lg:w-auto"
                >
                  <X className="h-3.5 w-3.5" />
                  Limpar
                </Button>
              )}
            </div>

            {temFiltroAtivo && (
              <p className="text-xs text-muted-foreground">
                Recorte atual:{" "}
                <strong className="text-foreground">{formatNum(filtradas.length)}</strong>{" "}
                {casa === "camara" ? "deputados" : "senadores"} ·{" "}
                <strong className="font-numeric text-foreground">
                  {formatReais(totalRecorte)}
                </strong>{" "}
                somados.
              </p>
            )}
          </Card>

          <p className="text-sm leading-relaxed text-muted-foreground">
            {visao === "ufs"
              ? "O teto da cota muda conforme o estado (quem mora longe de Brasília gasta mais com passagens). A tabela abaixo ordena pela média por parlamentar em cada UF."
              : visao === "partidos"
                ? "Soma e média por parlamentar de cada partido no recorte escolhido. Bancadas maiores somam mais no total; compare também a coluna de média por parlamentar."
                : "O valor da cota muda conforme o estado: quem mora longe de Brasília tem cota maior porque gasta mais com passagens. Para comparar de forma justa, filtre pela UF ou veja a aba Por UF."}
          </p>

          {visao === "parlamentares" && (
            <Ranking
              key={`${ano}-${casa}-${uf}-${partido}-${soSinais}-${ordem.campo}-${ordem.desc}`}
              linhas={linhas}
              ordem={ordem}
              onOrdenar={alternarOrdem}
              onMudarOrdemMobile={setOrdem}
            />
          )}

          {visao === "partidos" && (
            <TabelaAgregada
              grupos={porPartido}
              tituloColuna="Partido"
              onSelecionar={(p) => {
                if (p !== "Sem informação") setPartido(p);
                setVisao("parlamentares");
              }}
            />
          )}

          {visao === "ufs" && (
            <TabelaAgregada
              grupos={porUf}
              tituloColuna="Estado"
              destacarMedia
              onSelecionar={(u) => {
                if (u !== "Sem informação") setUf(u);
                setVisao("parlamentares");
              }}
            />
          )}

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
