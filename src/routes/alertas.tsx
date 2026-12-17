import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { FileSearch, MapPin } from "lucide-react";

import { DataFreshness, DataSkeleton, EmptyState, ErrorState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { SeverityBadge } from "@/components/severity-badge";
import { UF_NOME } from "@/components/brazil-map";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAlertsData } from "@/hooks/use-observa-data";
import { ALERTA_TIPOS, type AlertaTipo } from "@/lib/alertas-contas";
import { municipioPathParam } from "@/lib/municipio-url";

export const Route = createFileRoute("/alertas")({
  head: () => ({
    meta: [
      { title: "Alertas das contas das prefeituras — Bem-te-vi" },
      {
        name: "description",
        content:
          "Prefeituras que gastam mais do que arrecadam há anos, passam do limite de gasto com pessoal, fecham o ano sem caixa ou têm nota C ou D no Tesouro. Só dados oficiais.",
      },
    ],
  }),
  component: AlertasPage,
});

type Nivel = "Todos" | "Crítico" | "Atenção";

function AlertasPage() {
  const [nivel, setNivel] = useState<Nivel>("Todos");
  const [tipo, setTipo] = useState<AlertaTipo | "todos">("todos");
  const [uf, setUf] = useState("todas");
  const [limite, setLimite] = useState(50);
  const { data: alertas, error, isLoading, retry, source } = useAlertsData();

  const ufs = useMemo(() => Array.from(new Set(alertas.map((a) => a.uf))).sort(), [alertas]);
  const porTipo = useMemo(() => {
    const contagem = new Map<AlertaTipo, number>();
    for (const a of alertas) contagem.set(a.tipo, (contagem.get(a.tipo) ?? 0) + 1);
    return contagem;
  }, [alertas]);
  const filtrados = alertas.filter(
    (a) =>
      (nivel === "Todos" || a.level === nivel) &&
      (tipo === "todos" || a.tipo === tipo) &&
      (uf === "todas" || a.uf === uf),
  );
  const cidades = new Set(alertas.map((a) => a.municipioId)).size;
  const reiniciar = () => setLimite(50);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Alertas das contas"
        description={`${alertas.length.toLocaleString("pt-BR")} alertas em ${cidades.toLocaleString("pt-BR")} prefeituras, a partir do que elas mesmas entregaram ao Tesouro Nacional. Um alerta é um ponto para conferir, não prova de irregularidade.`}
      />

      <DataFreshness source={source} onRetry={retry} />

      {isLoading && <DataSkeleton rows={5} />}

      {error && (
        <ErrorState
          title="Falha ao carregar alertas"
          description="Não foi possível carregar os dados das prefeituras."
          onRetry={retry}
        />
      )}

      {!isLoading && !error && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {(Object.keys(ALERTA_TIPOS) as AlertaTipo[]).map((chave) => {
              const ativo = tipo === chave;
              return (
                <button
                  key={chave}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => {
                    setTipo(ativo ? "todos" : chave);
                    reiniciar();
                  }}
                  className={
                    "rounded-xl border p-3 text-left transition-colors hover:border-primary/50 " +
                    (ativo ? "border-primary bg-accent" : "border-border bg-card")
                  }
                >
                  <div className="text-xs text-muted-foreground">{ALERTA_TIPOS[chave]}</div>
                  <div className="mt-1 font-numeric text-xl font-bold tabular-nums">
                    {(porTipo.get(chave) ?? 0).toLocaleString("pt-BR")}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["Todos", "Crítico", "Atenção"] as const).map((f) => (
              <Button
                key={f}
                variant={nivel === f ? "default" : "outline"}
                size="sm"
                className="h-10 px-3.5 text-sm md:h-9 md:text-xs"
                onClick={() => {
                  setNivel(f);
                  reiniciar();
                }}
              >
                {f}
              </Button>
            ))}
            <Select
              value={uf}
              onValueChange={(v) => {
                setUf(v);
                reiniciar();
              }}
            >
              <SelectTrigger
                className="h-10 w-full text-sm sm:w-52 md:h-9 md:text-xs"
                aria-label="Estado"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todos os estados</SelectItem>
                {ufs.map((sigla) => (
                  <SelectItem key={sigla} value={sigla}>
                    {UF_NOME[sigla] ?? sigla} ({sigla})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">
              {filtrados.length.toLocaleString("pt-BR")} alertas
            </span>
          </div>

          {filtrados.length === 0 && (
            <EmptyState
              title="Nenhum alerta encontrado"
              description="Nenhuma prefeitura tem alerta com esses filtros."
            />
          )}

          {filtrados.length > 0 && (
            <div className="flex flex-col gap-3">
              {filtrados.slice(0, limite).map((a) => (
                <Card key={a.id} className="p-4 transition-colors hover:border-primary/40">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <SeverityBadge level={a.level} />
                        <span className="text-xs text-muted-foreground">
                          {ALERTA_TIPOS[a.tipo]}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold">{a.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {a.municipio} / {a.uf} · {a.populacao.toLocaleString("pt-BR")} hab.
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <FileSearch className="h-3 w-3" />
                          {a.fonte}, {a.periodo}
                        </span>
                      </div>
                    </div>
                    <Button asChild variant="outline" size="sm" className="h-8 shrink-0 text-xs">
                      <Link
                        to="/municipios/$id"
                        params={{
                          id: municipioPathParam({ id: a.municipioId, nome: a.municipio }),
                        }}
                      >
                        Ver a cidade
                      </Link>
                    </Button>
                  </div>
                </Card>
              ))}
              {filtrados.length > limite ? (
                <Button
                  variant="outline"
                  className="self-center"
                  onClick={() => setLimite(limite + 50)}
                >
                  Mostrar mais ({(filtrados.length - limite).toLocaleString("pt-BR")} restantes)
                </Button>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
