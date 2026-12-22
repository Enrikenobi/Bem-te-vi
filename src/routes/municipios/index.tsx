import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { ExportCsvButton } from "@/components/export-csv-button";
import { PageHeader } from "@/components/page-header";
import { Paginacao, usePaginacao } from "@/components/paginacao";
import { SearchInput } from "@/components/search-input";
import { SeverityBadge } from "@/components/severity-badge";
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
import { useMunicipiosIndexData, useReceitasByMunicipio } from "@/hooks/use-observa-data";
import { getMunicipioAnalytics } from "@/lib/analytics";
import { baixarCsv } from "@/lib/csv";
import { formatNum, formatBRL } from "@/lib/observa-data";
import { formatMilhoes } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/municipios/")({
  head: () => ({
    meta: [
      { title: "Municípios — Bem-te-vi" },
      {
        name: "description",
        content:
          "Lista nacional de municípios monitorados, com filtros por UF, porte e status fiscal.",
      },
    ],
  }),
  component: MunicipiosPage,
});

const POR_PAGINA = 50;

function MunicipiosPage() {
  const [q, setQ] = useState("");
  const [uf, setUf] = useState<string>("todas");
  const [porte, setPorte] = useState<string>("todos");
  const { data, error, isLoading, retry, source } = useMunicipiosIndexData({ query: q, uf, porte });
  const { filtered, municipios, ufs } = data;
  const receitasByMunicipio = useReceitasByMunicipio();
  const listaRef = useRef<HTMLDivElement>(null);
  const {
    atual: paginaAtual,
    total: totalPaginas,
    visiveis,
    setPagina,
  } = usePaginacao(filtered, POR_PAGINA);
  // Municípios reais (código IBGE) não têm IDH nem score com fonte oficial ainda.
  const temIdh = visiveis.some((m) => m.idh !== null);
  const temScore = visiveis.some((m) => !m.codigoIbge);

  const exportarCsv = () => {
    const sufixoUf = uf === "todas" ? "brasil" : uf.toLowerCase();
    baixarCsv(
      `bemtevi-municipios-${sufixoUf}.csv`,
      [
        { header: "Código IBGE", value: (m) => m.codigoIbge ?? m.id },
        { header: "Município", value: (m) => m.nome },
        { header: "UF", value: (m) => m.uf },
        { header: "População", value: (m) => m.populacao },
        { header: "Porte", value: (m) => m.porte },
        { header: "Exercício", value: (m) => m.exercicio },
        { header: "Receita (R$ milhões)", value: (m) => Number(m.receita.toFixed(3)) },
        { header: "Despesa (R$ milhões)", value: (m) => Number(m.despesa.toFixed(3)) },
        { header: "Receita per capita (R$)", value: (m) => Number(m.receitaPerCapita.toFixed(2)) },
        { header: "Status", value: (m) => m.status },
      ],
      filtered,
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Municípios"
        description="Base nacional de municípios brasileiros monitorados pela plataforma."
        actions={
          !isLoading && !error ? (
            <ExportCsvButton
              onClick={exportarCsv}
              count={filtered.length}
              disabled={filtered.length === 0}
            />
          ) : undefined
        }
      />

      <DataFreshness source={source} onRetry={retry} />

      <Card className="p-4">
        <div className="grid grid-cols-2 gap-2 sm:gap-3 md:flex md:items-center">
          <SearchInput
            value={q}
            onChange={(value) => {
              setQ(value);
              setPagina(1);
            }}
            placeholder="Buscar município…"
            ariaLabel="Buscar município"
            className="col-span-2 flex-1"
          />
          <Select
            value={uf}
            onValueChange={(v) => {
              setUf(v);
              setPagina(1);
            }}
          >
            <SelectTrigger aria-label="UF" className="h-10 w-full md:h-9 md:w-40">
              <SelectValue placeholder="UF" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as UFs</SelectItem>
              {ufs.map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={porte}
            onValueChange={(v) => {
              setPorte(v);
              setPagina(1);
            }}
          >
            <SelectTrigger aria-label="Porte" className="h-10 w-full md:h-9 md:w-44">
              <SelectValue placeholder="Porte" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os portes</SelectItem>
              <SelectItem value="Pequeno">Pequeno</SelectItem>
              <SelectItem value="Médio">Médio</SelectItem>
              <SelectItem value="Grande">Grande</SelectItem>
              <SelectItem value="Metrópole">Metrópole</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isLoading && <DataSkeleton rows={8} />}

      {error && (
        <ErrorState
          title="Falha ao carregar municípios"
          description="Não foi possível carregar a lista de municípios."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && filtered.length === 0 && (
        <EmptyState
          title="Nenhum município encontrado"
          description="Ajuste busca, UF ou porte para ampliar os resultados."
        />
      )}

      {!isLoading && !error && filtered.length > 0 && (
        <Card ref={listaRef} className="scroll-mt-20 overflow-hidden p-0">
          {/* IDH e score ainda não têm fonte oficial nos dados reais: a coluna só aparece com dado. */}
          <ul className="divide-y divide-border md:hidden">
            {visiveis.map((m) => {
              const analytics = getMunicipioAnalytics(m, { receitasByMunicipio });
              return (
                <li key={m.id}>
                  {/* O cartão inteiro é o link: alvo de toque maior no celular. */}
                  <Link
                    to="/municipios/$id"
                    params={{ id: municipioPathParam(m) }}
                    className="flex flex-col gap-2 px-4 py-3 active:bg-muted/60"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 text-[0.9375rem] font-semibold text-primary">
                        {m.nome}
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          {m.uf}
                        </span>
                      </span>
                      <SeverityBadge
                        level={
                          m.status === "Saudável"
                            ? "Saudável"
                            : m.status === "Atenção"
                              ? "Atenção"
                              : "Crítico"
                        }
                      />
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">População</dt>
                        <dd className="tabular-nums">{formatNum(m.populacao)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Porte</dt>
                        <dd className="tabular-nums">{m.porte}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Receita</dt>
                        <dd className="tabular-nums">{formatMilhoes(m.receita)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Despesa</dt>
                        <dd className="tabular-nums">{formatMilhoes(m.despesa)}</dd>
                      </div>
                      {analytics.score !== null && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Score</dt>
                          <dd className="tabular-nums font-medium">{analytics.score}</dd>
                        </div>
                      )}
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Município</TableHead>
                  <TableHead className="text-xs">UF</TableHead>
                  <TableHead className="text-xs text-right">População</TableHead>
                  {temIdh && <TableHead className="text-xs text-right">IDH</TableHead>}
                  <TableHead className="text-xs text-right">Receita (R$ mi)</TableHead>
                  <TableHead className="text-xs text-right">Despesa (R$ mi)</TableHead>
                  <TableHead className="text-xs">Porte</TableHead>
                  {temScore && <TableHead className="text-xs text-right">Score</TableHead>}
                  <TableHead className="text-xs">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((m) => {
                  const analytics = getMunicipioAnalytics(m, { receitasByMunicipio });
                  return (
                    <TableRow key={m.id} className="hover:bg-muted/40">
                      <TableCell className="font-medium">
                        <Link
                          to="/municipios/$id"
                          params={{ id: municipioPathParam(m) }}
                          className="text-primary underline-offset-4 hover:underline"
                        >
                          {m.nome}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{m.uf}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNum(m.populacao)}
                      </TableCell>
                      {temIdh && (
                        <TableCell className="text-right tabular-nums">
                          {m.idh === null ? "—" : m.idh.toFixed(3)}
                        </TableCell>
                      )}
                      <TableCell className="text-right tabular-nums">
                        {formatBRL(m.receita)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatBRL(m.despesa)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{m.porte}</TableCell>
                      {temScore && (
                        <TableCell className="text-right tabular-nums font-medium">
                          {analytics.score ?? "—"}
                        </TableCell>
                      )}
                      <TableCell>
                        <SeverityBadge
                          level={
                            m.status === "Saudável"
                              ? "Saudável"
                              : m.status === "Atenção"
                                ? "Atenção"
                                : "Crítico"
                          }
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Paginacao
            atual={paginaAtual}
            total={totalPaginas}
            quantidade={filtered.length}
            rotulo={`de ${formatNum(municipios.length)} municípios`}
            onChange={(pagina) => {
              setPagina(pagina);
              // Quem troca de página lá embaixo volta para o começo da lista.
              listaRef.current?.scrollIntoView({ block: "start" });
            }}
          />
        </Card>
      )}
    </div>
  );
}
