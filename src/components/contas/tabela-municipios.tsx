import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { Paginacao, usePaginacao } from "@/components/paginacao";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNum } from "@/lib/format";
import { municipioPathParam } from "@/lib/municipio-url";
import type { Municipio } from "@/lib/observa-data";

export type ColunaMunicipio = {
  titulo: string;
  valor: (m: Municipio) => ReactNode;
  /** Valor numérico para ordenar a coluna ao clicar no título. Sem ele, a coluna não ordena. */
  num?: (m: Municipio) => number | null;
  alinhar?: "direita";
};

type Ordem = { coluna: string; desc: boolean } | null;

/** Título de coluna que ordena ao clicar: maior primeiro, depois menor, depois a ordem da lista. */
function TituloOrdenavel({
  titulo,
  ordem,
  onClick,
  direita,
}: {
  titulo: string;
  ordem: Ordem;
  onClick: () => void;
  direita?: boolean;
}) {
  const ativo = ordem?.coluna === titulo;
  const Icone = !ativo ? ArrowUpDown : ordem.desc ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 hover:text-foreground ${direita ? "flex-row-reverse" : ""} ${ativo ? "text-foreground" : ""}`}
      aria-label={`Ordenar por ${titulo}${ativo ? (ordem.desc ? ", do maior para o menor" : ", do menor para o maior") : ""}`}
    >
      {titulo}
      <Icone aria-hidden className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

const POR_PAGINA = 25;

function ariaSort(ordem: Ordem, coluna: string) {
  if (ordem?.coluna !== coluna) return "none" as const;
  return ordem.desc ? ("descending" as const) : ("ascending" as const);
}

function NomeMunicipio({ m }: { m: Municipio }) {
  return (
    <>
      <Link
        to="/municipios/$id"
        params={{ id: municipioPathParam(m) }}
        className="text-primary underline-offset-4 hover:underline"
      >
        {m.nome}
      </Link>
      <span className="ml-1.5 text-xs text-muted-foreground">{m.uf}</span>
    </>
  );
}

/**
 * Lista paginada de municípios com colunas livres. A lista já chega ordenada.
 * No celular vira cartões (nome em cima, valores em pares rótulo/valor); a partir de md, tabela.
 */
export function TabelaMunicipios({
  linhas,
  colunas,
  vazio = "Nenhum município nesta lista.",
}: {
  linhas: Municipio[];
  colunas: ColunaMunicipio[];
  vazio?: string;
}) {
  const [ordem, setOrdem] = useState<Ordem>(null);
  const extratores = useMemo(() => {
    const out: Record<string, (m: Municipio) => number | null> = {
      Município: () => null,
      População: (m) => m.populacao,
    };
    for (const c of colunas) if (c.num) out[c.titulo] = c.num;
    return out;
  }, [colunas]);
  const ordenadas = useMemo(() => {
    if (!ordem) return linhas;
    if (ordem.coluna === "Município") {
      const r = [...linhas].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      return ordem.desc ? r.reverse() : r;
    }
    const f = extratores[ordem.coluna];
    if (!f) return linhas;
    // Sem dado vai sempre para o fim, nos dois sentidos.
    return [...linhas].sort((a, b) => {
      const va = f(a);
      const vb = f(b);
      if (va == null) return vb == null ? 0 : 1;
      if (vb == null) return -1;
      return ordem.desc ? vb - va : va - vb;
    });
  }, [linhas, ordem, extratores]);
  const alternar = (coluna: string) =>
    setOrdem((o) =>
      o?.coluna !== coluna
        ? { coluna, desc: coluna !== "Município" }
        : o.desc === (coluna !== "Município")
          ? { coluna, desc: !o.desc }
          : null,
    );
  const { atual, total, inicio, visiveis, setPagina } = usePaginacao(ordenadas, POR_PAGINA);

  if (!linhas.length) {
    return <Card className="p-6 text-sm text-muted-foreground">{vazio}</Card>;
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground md:hidden">
        <label htmlFor="ordem-celular">Ordenar por</label>
        <select
          id="ordem-celular"
          className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm text-foreground"
          value={ordem ? `${ordem.coluna}|${ordem.desc ? "d" : "a"}` : ""}
          onChange={(e) => {
            const [coluna, dir] = e.target.value.split("|");
            setOrdem(coluna ? { coluna, desc: dir === "d" } : null);
          }}
        >
          <option value="">Ordem da lista</option>
          {Object.keys(extratores).flatMap((t) => [
            <option key={`${t}d`} value={`${t}|d`}>
              {t === "Município" ? "Município (Z–A)" : `${t}: maior primeiro`}
            </option>,
            <option key={`${t}a`} value={`${t}|a`}>
              {t === "Município" ? "Município (A–Z)" : `${t}: menor primeiro`}
            </option>,
          ])}
        </select>
      </div>
      <ol className="divide-y divide-border md:hidden">
        {visiveis.map((m, i) => (
          <li key={m.id} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-baseline gap-2 text-[0.9375rem] font-medium">
              <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">
                {inicio + i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <NomeMunicipio m={m} />
              </span>
              <span className="shrink-0 text-xs font-normal text-muted-foreground">
                {formatNum(m.populacao)} hab.
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 pl-8 text-sm">
              {colunas.map((c) => (
                <div key={c.titulo} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{c.titulo}</dt>
                  <dd className="tabular-nums">{c.valor(m)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-xs">#</TableHead>
              <TableHead className="text-xs" aria-sort={ariaSort(ordem, "Município")}>
                <TituloOrdenavel
                  titulo="Município"
                  ordem={ordem}
                  onClick={() => alternar("Município")}
                />
              </TableHead>
              <TableHead className="text-right text-xs" aria-sort={ariaSort(ordem, "População")}>
                <TituloOrdenavel
                  titulo="População"
                  ordem={ordem}
                  onClick={() => alternar("População")}
                  direita
                />
              </TableHead>
              {colunas.map((c) => (
                <TableHead
                  key={c.titulo}
                  className={c.alinhar ? "text-right text-xs" : "text-xs"}
                  aria-sort={c.num ? ariaSort(ordem, c.titulo) : undefined}
                >
                  {c.num ? (
                    <TituloOrdenavel
                      titulo={c.titulo}
                      ordem={ordem}
                      onClick={() => alternar(c.titulo)}
                      direita={c.alinhar === "direita"}
                    />
                  ) : (
                    c.titulo
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiveis.map((m, i) => (
              <TableRow key={m.id} className="hover:bg-muted/40">
                <TableCell className="tabular-nums text-muted-foreground">
                  {inicio + i + 1}
                </TableCell>
                <TableCell className="font-medium">
                  <NomeMunicipio m={m} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatNum(m.populacao)}</TableCell>
                {colunas.map((c) => (
                  <TableCell
                    key={c.titulo}
                    className={c.alinhar ? "text-right tabular-nums" : undefined}
                  >
                    {c.valor(m)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Paginacao atual={atual} total={total} quantidade={linhas.length} onChange={setPagina} />
    </Card>
  );
}
