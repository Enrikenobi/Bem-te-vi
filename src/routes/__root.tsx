import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  useRouterState,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Analytics } from "@vercel/analytics/react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { TopBar } from "@/components/top-bar";
import { TabBar } from "@/components/tab-bar";
import { DataSourceBanner } from "@/components/data-source-banner";
import { themeInitScript } from "@/components/theme-toggle";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          O recurso solicitado não existe ou foi movido.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Erro ao carregar a página
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo inesperado aconteceu. Tente novamente ou volte ao início.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#007a3d" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Bem-te-vi" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: "Bem-te-vi — Dados públicos municipais" },
      {
        name: "description",
        content:
          "Plataforma nacional de análise de dados públicos municipais, transparência e indicadores socioeconômicos.",
      },
      { property: "og:title", content: "Bem-te-vi — Dados públicos municipais" },
      {
        property: "og:description",
        content:
          "Plataforma nacional de análise de dados públicos municipais, transparência e indicadores socioeconômicos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:title", content: "Bem-te-vi — Dados públicos municipais" },
      {
        name: "twitter:description",
        content:
          "Plataforma nacional de análise de dados públicos municipais, transparência e indicadores socioeconômicos.",
      },
      {
        property: "og:image",
        content: "https://bemtevi-br.vercel.app/og.png",
      },
      {
        name: "twitter:image",
        content: "https://bemtevi-br.vercel.app/og.png",
      },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <HeadContent />
      </head>
      <body>
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
        >
          Pular para o conteúdo
        </a>
        {children}
        {/* Contagem de acessos (Vercel Web Analytics): sem cookies, só conta visitas. */}
        <Analytics />
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // A página inicial é uma landing de largura total, sem menu lateral nem barra do painel.
  const isLanding = useRouterState({ select: (s) => s.location.pathname === "/" });
  // O mapa usa a tela toda: em monitores largos o limite de 1400 px deixava margens vazias.
  const largo = useRouterState({ select: (s) => s.location.pathname.startsWith("/mapa") });
  // Enquanto a próxima página carrega, uma barra fina no topo mostra que o clique funcionou.
  const carregando = useRouterState({ select: (s) => s.status === "pending" });
  const barra = carregando ? (
    <div
      role="progressbar"
      aria-label="Carregando a página"
      className="fixed inset-x-0 top-0 z-[60] h-1 animate-pulse bg-primary"
    />
  ) : null;
  if (isLanding) {
    return (
      <QueryClientProvider client={queryClient}>
        {barra}
        <Outlet />
      </QueryClientProvider>
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      {barra}
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <TopBar />
          <DataSourceBanner />
          <main
            id="conteudo"
            className={`pb-tabbar mx-auto w-full flex-1 px-4 pt-6 md:px-6 md:py-8 lg:px-10 ${largo ? "max-w-[2000px]" : "max-w-[1400px]"}`}
          >
            <Outlet />
          </main>
          <TabBar />
        </SidebarInset>
      </SidebarProvider>
    </QueryClientProvider>
  );
}
