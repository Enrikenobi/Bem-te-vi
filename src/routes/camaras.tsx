import { createFileRoute, Link } from "@tanstack/react-router";
import { Landmark, Scale, UserRound, Users } from "lucide-react";
import { useMemo, useState } from "react";

import { BarList } from "@/components/charts/bar-list";
import { DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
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
import { usePoliticaResumo } from "@/hooks/use-observa-data";
import { formatNum, formatReais } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";
import { pct1, reaisCheio } from "@/lib/politica";

export const Route = createFileRoute("/camaras")({
  head: () => ({
    meta: [
      { title: "Quanto custam as câmaras de vereadores — Bem-te-vi" },
      {
        name: "description",
        content:
          "Custo das câmaras municipais por habitante e por vereador, comparado com cidades do mesmo tamanho, e quem foi eleito em cada cidade.",
      },
    ],
  }),
  component: CamarasPage,
});

type Ordem = "porHabitante" | "porVereador" | "pctReceitaPropria";

const ordens: { value: Ordem; label: string }[] = [
  { value: "porHabitante", label: "Por habitante" },
  { value: "porVereador", label: "Por vereador" },
  { value: "pctReceitaPropria", label: "Sobre a receita própria" },
];

function CamarasPage() {
  const { data, disponivel, error, isLoading, retry } = usePoliticaResumo();
  const [ordem, setOrdem] = useState<Ordem>("porHabitante");
  const [faixa, setFaixa] = useState<string>("todas");

  const ranking = useMemo(() => {
    if (!data) return [];
    return data.ranking
      .filter((r) => faixa === "todas" || r.faixa === faixa)
      .filter((r) => r[ordem] != null)
      .sort((a, b) => (b[ordem] ?? 0) - (a[ordem] ?? 0))
      .slice(0, 50);
  }, [data, faixa, ordem]);

  const b = data?.brasil;
  // Os 14 maiores partidos e o resto somado em "Outros": a lista fecha com o total de prefeituras.
  const partidos = useMemo(() => {
    const lista = data?.prefeitosPorPartido ?? [];
    const comPrefeito = lista.reduce((s, p) => s + p.prefeitos, 0);
    const topo = lista.slice(0, 14).map((p) => ({ label: p.sigla, value: p.prefeitos }));
    const resto = lista.slice(14);
    const itens = resto.length
      ? [
          ...topo,
          {
            label: `Outros (${resto.length} partidos)`,
            value: resto.reduce((s, p) => s + p.prefeitos, 0),
          },
        ]
      : topo;
    const total = data?.brasil.municipiosComEleitos ?? comPrefeito;
    return { itens, comPrefeito, semPrefeito: Math.max(0, total - comPrefeito) };
  }, [data]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Quanto custam as câmaras de vereadores"
        description="Custo do Legislativo de cada cidade comparado com o de cidades do mesmo tamanho, e quem foi eleito em 2024."
      />

      {isLoading && <DataSkeleton rows={8} />}
      {error && (
        <ErrorState
          title="Falha ao carregar as câmaras"
          description="Tente novamente em instantes."
          onRetry={retry}
        />
      )}
      {!isLoading && !error && (!disponivel || !data) && (
        <EmptyState
          title="Dados das câmaras ainda não publicados"
          description="Eles chegam na próxima atualização da base pública."
        />
      )}

      {data && b && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label={`Custo das ${formatNum(b.camarasNoCustoTotal ?? b.camarasComDado)} câmaras com balanço de ${b.custoCamarasExercicio ?? "—"}`}
              value={formatReais(b.custoCamaras)}
              icon={Landmark}
            />
            <KpiCard
              label="Câmaras que custam mais que a receita própria"
              value={formatNum(b.camarasCustamMaisQueReceitaPropria)}
              hint="Custo do Legislativo maior que tudo o que a cidade arrecada com impostos e taxas próprios. É possível: a câmara é paga com o repasse obrigatório da prefeitura (duodécimo), que sai do orçamento inteiro, inclusive do dinheiro que vem da União e do estado."
              icon={Scale}
            />
            <KpiCard
              label={data.eleicao ? `Vereadores eleitos em ${data.eleicao}` : "Vereadores eleitos"}
              value={formatNum(b.vereadores)}
              hint={`${pct1(b.vereadorasPct)} são mulheres; ${pct1(b.vereadoresReeleitosPct)} se reelegeram.`}
              icon={Users}
            />
            <KpiCard
              label="Prefeitos reeleitos"
              value={pct1(b.prefeitosReeleitosPct)}
              hint={`${pct1(b.prefeitasPct)} das prefeituras são comandadas por mulheres.`}
              icon={UserRound}
            />
          </div>
          {b.camarasComRgf > 0 && (
            <p className="text-sm text-muted-foreground">
              {b.camarasPessoalAcimaLimite > 0
                ? `${formatNum(b.camarasPessoalAcimaLimite)} de ${formatNum(b.camarasComRgf)} câmaras com Relatório de Gestão Fiscal consistente gastaram`
                : `Nenhuma das ${formatNum(b.camarasComRgf)} câmaras com Relatório de Gestão Fiscal consistente gastou`}{" "}
              com pessoal mais do que os 6% da receita corrente líquida permitidos pela Lei de
              Responsabilidade Fiscal. Relatórios com percentual impossível (erro de preenchimento)
              ficam de fora.
            </p>
          )}

          <section className="flex flex-col gap-4">
            <SectionHeading
              title="O tamanho da cidade muda tudo"
              description="Cidades pequenas pagam mais por habitante: a câmara tem custo mínimo (no mínimo 9 vereadores, sede, servidores) dividido por pouca gente."
            />
            <Card className="overflow-hidden p-0">
              <ul className="divide-y divide-border md:hidden">
                {data.faixas.map((f) => (
                  <li key={f.faixa} className="flex flex-col gap-2 px-4 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[0.9375rem] font-semibold">{f.faixa} hab.</span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {formatNum(f.municipios)} cidades · {f.vereadoresMediana ?? "—"} vereadores
                      </span>
                    </div>
                    <dl className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                      <div>
                        <dt className="text-[0.7rem] text-muted-foreground">Por hab.</dt>
                        <dd className="font-semibold tabular-nums">
                          {f.porHabitante ? reaisCheio(f.porHabitante.mediana) : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.7rem] text-muted-foreground">Por vereador</dt>
                        <dd className="tabular-nums">
                          {f.porVereador ? formatReais(f.porVereador.mediana) : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.7rem] text-muted-foreground">Rec. própria</dt>
                        <dd className="tabular-nums">
                          {f.pctReceitaPropria ? pct1(f.pctReceitaPropria.mediana) : "—"}
                        </dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Habitantes</TableHead>
                      <TableHead className="text-right text-xs">Cidades</TableHead>
                      <TableHead className="text-right text-xs">Vereadores (mediana)</TableHead>
                      <TableHead className="text-right text-xs">Custo por habitante</TableHead>
                      <TableHead className="text-right text-xs">Custo por vereador</TableHead>
                      <TableHead className="text-right text-xs">Sobre a receita própria</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.faixas.map((f) => (
                      <TableRow key={f.faixa}>
                        <TableCell className="font-medium">{f.faixa}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatNum(f.municipios)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {f.vereadoresMediana ?? "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {f.porHabitante ? reaisCheio(f.porHabitante.mediana) : "—"}
                          {f.porHabitante && (
                            <div className="text-[0.7rem] text-muted-foreground">
                              metade entre {reaisCheio(f.porHabitante.p25)} e{" "}
                              {reaisCheio(f.porHabitante.p75)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {f.porVereador ? formatReais(f.porVereador.mediana) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {f.pctReceitaPropria ? pct1(f.pctReceitaPropria.mediana) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                Medianas do último balanço (DCA) entregue por cidade: a maioria é de{" "}
                {b.custoCamarasExercicio ?? "o ano mais recente"}, e quem ainda não entregou esse
                ano entra com o anterior. Por isso esta tabela cobre mais cidades que o custo total
                do topo, que soma só câmaras com balanço de{" "}
                {b.custoCamarasExercicio ?? "um mesmo ano"}. "Metade entre" é o intervalo entre o 1º
                e o 3º quartil. Custo da câmara é a despesa empenhada na função Legislativa. Acima
                de 100% da receita própria quer dizer que a câmara custa mais do que a cidade
                arrecada sozinha; ela é paga com o orçamento inteiro, que inclui o que vem da União
                e do estado.
              </p>
            </Card>
          </section>

          <section className="flex flex-col gap-4">
            <SectionHeading
              title="As câmaras mais caras"
              description="Compare só com cidades do mesmo tamanho para não punir as pequenas."
            />
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <SegmentedControl
                value={ordem}
                onChange={setOrdem}
                options={ordens}
                ariaLabel="Ordenar por"
              />
              <Select value={faixa} onValueChange={setFaixa}>
                <SelectTrigger
                  aria-label="Tamanho da cidade"
                  className="h-10 w-full sm:w-56 md:h-9"
                >
                  <SelectValue placeholder="Tamanho da cidade" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as cidades</SelectItem>
                  {data.faixas.map((f) => (
                    <SelectItem key={f.faixa} value={f.faixa}>
                      {f.faixa} habitantes
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Card className="overflow-hidden p-0">
              <ol className="divide-y divide-border md:hidden">
                {ranking.map((r, i) => (
                  <li key={r.codigoIbge} className="flex flex-col gap-2 px-4 py-3">
                    <div className="flex items-baseline gap-2">
                      <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <Link
                          to="/municipios/$id"
                          params={{ id: municipioPathParam({ id: r.codigoIbge, nome: r.nome }) }}
                          className="font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          {r.nome}
                        </Link>
                        <span className="ml-1.5 text-xs text-muted-foreground">
                          {r.uf} · {r.faixa}
                        </span>
                      </span>
                      <span className="font-numeric shrink-0 text-sm font-bold text-primary">
                        {ordem === "porHabitante"
                          ? r.porHabitante != null
                            ? reaisCheio(r.porHabitante)
                            : "—"
                          : ordem === "porVereador"
                            ? r.porVereador != null
                              ? formatReais(r.porVereador)
                              : "—"
                            : pct1(r.pctReceitaPropria)}
                      </span>
                    </div>
                    <dl className="grid grid-cols-3 gap-2 pl-8 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Por hab.</dt>
                        <dd className="tabular-nums">
                          {r.porHabitante != null ? reaisCheio(r.porHabitante) : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Por vereador</dt>
                        <dd className="tabular-nums">
                          {r.porVereador != null ? formatReais(r.porVereador) : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Rec. própria</dt>
                        <dd className="tabular-nums">{pct1(r.pctReceitaPropria)}</dd>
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
                      <TableHead className="text-xs">Cidade</TableHead>
                      <TableHead className="text-right text-xs">Por habitante</TableHead>
                      <TableHead className="text-right text-xs">Por vereador</TableHead>
                      <TableHead className="text-right text-xs">Sobre a receita própria</TableHead>
                      <TableHead className="hidden text-right text-xs md:table-cell">
                        Folha / RCL
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ranking.map((r, i) => (
                      <TableRow key={r.codigoIbge}>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {i + 1}
                        </TableCell>
                        <TableCell>
                          <Link
                            to="/municipios/$id"
                            params={{ id: municipioPathParam({ id: r.codigoIbge, nome: r.nome }) }}
                            className="font-medium text-primary underline-offset-4 hover:underline"
                          >
                            {r.nome}
                          </Link>
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            {r.uf} · {r.faixa}
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {r.porHabitante != null ? reaisCheio(r.porHabitante) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {r.porVereador != null ? formatReais(r.porVereador) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {pct1(r.pctReceitaPropria)}
                        </TableCell>
                        <TableCell
                          className={`hidden text-right tabular-nums md:table-cell ${
                            r.pessoalPct != null && r.pessoalPct > 6
                              ? "font-semibold text-destructive"
                              : ""
                          }`}
                        >
                          {pct1(r.pessoalPct)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </section>

          {data.prefeitosPorPartido.length > 0 && (
            <section className="flex flex-col gap-4">
              <SectionHeading
                title={
                  data.eleicao
                    ? `Prefeituras por partido (eleição de ${data.eleicao})`
                    : "Prefeituras por partido"
                }
                description="Contando eleições suplementares posteriores."
              />
              <Card className="flex flex-col gap-3 p-5">
                <BarList
                  items={partidos.itens}
                  format={(v) => `${formatNum(v)} ${v === 1 ? "prefeitura" : "prefeituras"}`}
                />
                <p className="text-xs text-muted-foreground">
                  {formatNum(partidos.comPrefeito)} prefeituras com prefeito eleito na base do TSE
                  {partidos.semPrefeito > 0
                    ? `; ${formatNum(partidos.semPrefeito)} sem prefeito eleito registrado nela`
                    : ""}
                  .
                </p>
              </Card>
            </section>
          )}

          <SourceNote title="Fontes e escopo">
            TSE (candidatos, votação e bens declarados) e SICONFI/Tesouro Nacional (DCA e Relatório
            de Gestão Fiscal do Poder Legislativo). O gasto individual de cada vereador (verba de
            gabinete, diárias) não tem base nacional: fica no portal de cada câmara.
          </SourceNote>
        </>
      )}
    </div>
  );
}
