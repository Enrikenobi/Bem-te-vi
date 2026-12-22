import { Link } from "@tanstack/react-router";
import {
  ArrowUp,
  BookOpen,
  Download,
  ExternalLink,
  Github,
  MessageSquareWarning,
} from "lucide-react";

import { BrandMark } from "@/components/app-sidebar";
import { useObservaDataSource } from "@/hooks/use-observa-data";
import { ISSUES_URL, REPO_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

/**
 * Rodapé editorial compartilhado por todas as páginas do painel e pela landing.
 * Concentra contexto de isenção, links de transparência/código aberto, licenças e voltar ao topo.
 */
export function AppFooter({ variant = "painel" }: { variant?: "painel" | "landing" }) {
  const { source } = useObservaDataSource();
  const maxW = variant === "landing" ? "max-w-6xl" : "max-w-[1400px]";
  const atualizado =
    source.kind === "api" && !source.isPending && source.updatedAt
      ? new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeZone: "UTC",
        }).format(new Date(source.updatedAt))
      : null;

  const subirTopo = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="pb-tabbar mt-auto border-t border-border/80 bg-card/45 text-muted-foreground">
      <div className={cn("mx-auto flex w-full flex-col gap-6 px-4 py-8 md:px-6 lg:px-10", maxW)}>
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="flex max-w-xl flex-col gap-2">
            <Link
              to="/"
              className="inline-flex w-fit items-center gap-2 rounded-md text-foreground focus-visible:outline-2"
            >
              <BrandMark className="h-6 w-6 shrink-0" />
              <span className="text-base font-bold">
                Bem-te-<span className="text-primary">vi</span>
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                · Dados públicos municipais
              </span>
            </Link>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Todos os números vêm de bases oficiais (SICONFI/Tesouro Nacional, IBGE, PNCP, TSE,
              CGU, Câmara e Senado). Alertas e rankings destacam pontos para conferência nos
              documentos oficiais e não constituem acusação.
            </p>
          </div>

          <nav
            aria-label="Links do rodapé"
            className="grid grid-cols-2 gap-x-8 gap-y-2.5 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-2"
          >
            <Link
              to="/metodologia"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <BookOpen aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
              Metodologia
            </Link>
            <Link
              to="/relatorios"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <Download aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
              Baixar dados
            </Link>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <Github aria-hidden className="h-3.5 w-3.5 shrink-0" />
              GitHub
              <ExternalLink aria-hidden className="h-3 w-3 opacity-60" />
            </a>
            <a
              href={ISSUES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <MessageSquareWarning aria-hidden className="h-3.5 w-3.5 shrink-0" />
              Avisar erro
            </a>
          </nav>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Código aberto (MIT) · Dados abertos (CC BY 4.0)</span>
            {atualizado && (
              <span className="tabular-nums text-muted-foreground/80">
                · Base atualizada em {atualizado}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={subirTopo}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background/70 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <ArrowUp aria-hidden className="h-3.5 w-3.5" />
            Voltar ao topo
          </button>
        </div>
      </div>
    </footer>
  );
}
