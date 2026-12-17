import { Link, useRouterState } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Building2, Home, Map as MapIcon, Menu, Scale, Vote } from "lucide-react";

import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

type Aba = { titulo: string; to: string; icon: LucideIcon; ativo: (path: string) => boolean };

const ABAS: Aba[] = [
  { titulo: "Início", to: "/painel", icon: Home, ativo: (p) => p === "/painel" },
  {
    titulo: "Cidades",
    to: "/municipios",
    icon: Building2,
    ativo: (p) => p.startsWith("/municipios"),
  },
  { titulo: "Contas", to: "/contas", icon: Scale, ativo: (p) => p.startsWith("/contas") },
  { titulo: "Emendas", to: "/emendas", icon: Vote, ativo: (p) => p.startsWith("/emendas") },
];

const itemClasse =
  "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[0.6875rem] font-semibold transition-colors";

function Barra({ children }: { children: ReactNode }) {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/80 md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch gap-1 px-2 py-1.5">{children}</div>
    </nav>
  );
}

function Abas() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <>
      {ABAS.map((a) => {
        const ativo = a.ativo(path);
        return (
          <Link
            key={a.to}
            to={a.to}
            aria-current={ativo ? "page" : undefined}
            className={cn(
              itemClasse,
              ativo ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              className={cn(
                "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                ativo && "bg-accent",
              )}
            >
              <a.icon aria-hidden className="h-5 w-5" />
            </span>
            <span className="truncate">{a.titulo}</span>
          </Link>
        );
      })}
    </>
  );
}

/** Barra de abas fixa no rodapé do celular, como num app. A última aba abre o menu completo. */
export function TabBar() {
  const { openMobile, setOpenMobile } = useSidebar();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const algumaAbaAtiva = ABAS.some((a) => a.ativo(path));
  const maisAtivo = openMobile || !algumaAbaAtiva;

  return (
    <Barra>
      <Abas />
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        aria-expanded={openMobile}
        aria-label="Abrir menu completo"
        className={cn(
          itemClasse,
          maisAtivo ? "text-primary" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <span
          className={cn(
            "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
            maisAtivo && "bg-accent",
          )}
        >
          <Menu aria-hidden className="h-5 w-5" />
        </span>
        <span>Mais</span>
      </button>
    </Barra>
  );
}

/** Variante da página de apresentação, que não tem menu lateral: a última aba leva ao mapa. */
export function TabBarLanding() {
  return (
    <Barra>
      <Abas />
      <Link to="/mapa" className={cn(itemClasse, "text-muted-foreground hover:text-foreground")}>
        <span className="flex h-7 w-12 items-center justify-center rounded-full">
          <MapIcon aria-hidden className="h-5 w-5" />
        </span>
        <span>Mapa</span>
      </Link>
    </Barra>
  );
}
