import { Link, useRouterState } from "@tanstack/react-router";

import { BrandMark } from "@/components/app-sidebar";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { BuscaGlobal } from "@/components/busca-global";
import { ExercicioSelect } from "@/components/exercicio-select";
import { ThemeToggle } from "@/components/theme-toggle";

// Mesma largura e respiro do <main>, para o topo alinhar com o conteúdo da página.
export function TopBar() {
  const largo = useRouterState({ select: (s) => s.location.pathname.startsWith("/mapa") });
  return (
    <header className="sticky top-0 z-30 h-16 shrink-0 border-b border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div
        className={`mx-auto flex h-full w-full items-center ${largo ? "max-w-[2000px]" : "max-w-[1400px]"} gap-2 px-3 sm:gap-3 sm:px-4 md:px-6 lg:px-10`}
      >
        <SidebarTrigger
          className="-ml-2 hidden h-9 w-9 md:inline-flex"
          aria-label="Abrir ou fechar o menu"
        />

        {/* No celular o menu lateral fica escondido, então o logo daqui é o caminho de volta à landing.
            Abaixo de 360 px (iPhone SE antigo) só o pássaro fica, para caber o seletor, o tema e a busca. */}
        <Link
          to="/"
          aria-label="Bem-te-vi — página inicial"
          className="-ml-1 flex h-11 shrink-0 items-center gap-2 rounded-md px-1 focus-visible:outline-2 md:hidden"
        >
          <BrandMark className="h-7 w-7 shrink-0" />
          <span className="hidden whitespace-nowrap text-base font-bold min-[360px]:inline">
            Bem-te-<span className="text-primary">vi</span>
          </span>
        </Link>

        <BuscaGlobal />

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <ExercicioSelect />
          <ThemeToggle />
        </div>
      </div>
      <div
        aria-hidden
        className="faixa-brasil absolute inset-x-0 bottom-0 h-[3px] translate-y-full"
      />
    </header>
  );
}
