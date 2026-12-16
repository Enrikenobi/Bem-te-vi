import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Building2,
  Trophy,
  Map,
  GitCompare,
  TrendingUp,
  TrendingDown,
  FileSignature,
  Coins,
  Activity,
  AlertTriangle,
  FileText,
  BookOpen,
  Scale,
  HandCoins,
  Receipt,
  Wallet,
  Gauge,
  Landmark,
  Music,
  Users,
  Vote,
  Github,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useEffect, useState } from "react";

import { REPO_URL } from "@/lib/site";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";

// Só o Panorama fica aberto por padrão; os outros grupos abrem com um toque (e sozinhos
// quando a página atual está neles). A escolha fica salva no navegador.
type Grupo = {
  label: string;
  recolhivel?: boolean;
  items: Array<{ title: string; url: string; icon: typeof LayoutDashboard }>;
};

const groups: Grupo[] = [
  {
    label: "Panorama",
    items: [
      { title: "Visão Geral", url: "/painel", icon: LayoutDashboard },
      { title: "Municípios", url: "/municipios", icon: Building2 },
      { title: "Mapa das cidades", url: "/mapa", icon: Map },
      { title: "Estados", url: "/estados", icon: Landmark },
    ],
  },
  {
    label: "Contas públicas",
    recolhivel: true,
    items: [
      { title: "Quem gasta mais", url: "/contas", icon: Scale },
      { title: "Quem financia", url: "/quem-financia", icon: HandCoins },
      { title: "Para onde vai o imposto", url: "/impostos", icon: Receipt },
    ],
  },
  {
    label: "Contratos",
    recolhivel: true,
    items: [
      { title: "Contratos das prefeituras", url: "/contratos", icon: FileSignature },
      { title: "Perto do limite", url: "/limite-dispensa", icon: Gauge },
      { title: "Gasto com shows", url: "/shows", icon: Music },
    ],
  },
  {
    label: "Políticos",
    recolhivel: true,
    items: [
      { title: "Câmaras e eleitos", url: "/camaras", icon: Users },
      { title: "Quem manda emendas", url: "/emendas", icon: Vote },
      { title: "Cota parlamentar", url: "/cotas", icon: Wallet },
    ],
  },
  {
    label: "Mais análises",
    recolhivel: true,
    items: [
      { title: "Ranking Nacional", url: "/ranking", icon: Trophy },
      { title: "Comparador", url: "/comparador", icon: GitCompare },
      { title: "Receitas", url: "/receitas", icon: TrendingUp },
      { title: "Despesas", url: "/despesas", icon: TrendingDown },
      { title: "FPM", url: "/fpm", icon: Coins },
      { title: "Indicadores", url: "/indicadores", icon: Activity },
      { title: "Alertas", url: "/alertas", icon: AlertTriangle },
      { title: "Baixar os dados", url: "/relatorios", icon: FileText },
    ],
  },
  {
    label: "Sobre os dados",
    items: [{ title: "Metodologia e fontes", url: "/metodologia", icon: BookOpen }],
  },
];

const CHAVE_GRUPOS = "bemtevi-menu-aberto";

function useGruposAbertos() {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      const salvo = localStorage.getItem(CHAVE_GRUPOS);
      if (salvo) setAbertos(JSON.parse(salvo));
    } catch {
      // localStorage indisponível: segue com o padrão
    }
  }, []);
  const alternar = (label: string, atual: boolean) =>
    setAbertos((v) => {
      const novo = { ...v, [label]: !atual };
      try {
        localStorage.setItem(CHAVE_GRUPOS, JSON.stringify(novo));
      } catch {
        // ignora
      }
      return novo;
    });
  return { abertos, alternar };
}

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (url: string) => (url === "/" ? path === "/" : path.startsWith(url));
  const { abertos, alternar } = useGruposAbertos();
  // Recolhida em ícones, a barra não mostra o título do grupo: mostra todos os ícones.
  const { state, isMobile, toggleSidebar } = useSidebar();
  const soIcones = state === "collapsed" && !isMobile;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 shrink-0 justify-center border-b border-sidebar-border py-0">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-md px-2 focus-visible:outline-2"
          aria-label="Bem-te-vi — página inicial"
        >
          <BrandMark className="h-7 w-7 shrink-0" />
          <div className="flex flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-[1.0625rem] font-bold text-foreground">
              Bem-te-<span className="text-primary">vi</span>
            </span>
            <span className="text-xs text-sidebar-foreground/80">Dados públicos municipais</span>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        {groups.map((g, i) => {
          const ativo = g.items.some((item) => isActive(item.url));
          const aberto = !g.recolhivel || soIcones || ativo || Boolean(abertos[g.label]);
          return (
            <SidebarGroup key={g.label} className="group-data-[collapsible=icon]:py-1">
              {/* Recolhida, a barra perde os títulos: um traço separa um grupo do outro. */}
              {i > 0 && soIcones ? <SidebarSeparator className="mx-1 mb-1" /> : null}
              {g.recolhivel ? (
                <SidebarGroupLabel asChild>
                  <button
                    type="button"
                    aria-expanded={aberto}
                    onClick={() => alternar(g.label, aberto)}
                    disabled={ativo}
                    className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-foreground/55 hover:text-sidebar-foreground"
                  >
                    {g.label}
                    <ChevronDown
                      aria-hidden
                      className={`h-3.5 w-3.5 transition-transform ${aberto ? "rotate-180" : ""}`}
                    />
                  </button>
                </SidebarGroupLabel>
              ) : (
                <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-foreground/55">
                  {g.label}
                </SidebarGroupLabel>
              )}
              <SidebarGroupContent hidden={!aberto}>
                <SidebarMenu>
                  {g.items.map((item) => (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive(item.url)}
                        tooltip={item.title}
                        className="h-9 rounded-lg text-[0.9375rem] font-medium text-sidebar-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground"
                      >
                        <Link to={item.url} aria-current={isActive(item.url) ? "page" : undefined}>
                          <item.icon className="h-4 w-4" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Código aberto no GitHub"
              className="h-9 rounded-lg text-[13px] text-sidebar-foreground/70 hover:text-sidebar-foreground"
            >
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                <Github aria-hidden className="h-4 w-4" />
                <span>Código aberto no GitHub</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {isMobile ? null : (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={toggleSidebar}
                tooltip="Expandir menu (Ctrl+B)"
                aria-label={soIcones ? "Expandir o menu" : "Recolher o menu"}
                className="h-9 rounded-lg text-[13px] text-sidebar-foreground/70 hover:text-sidebar-foreground"
              >
                {soIcones ? (
                  <PanelLeftOpen aria-hidden className="h-4 w-4" />
                ) : (
                  <PanelLeftClose aria-hidden className="h-4 w-4" />
                )}
                <span>Recolher menu</span>
                <kbd className="ml-auto rounded group-data-[collapsible=icon]:hidden border border-sidebar-border px-1.5 text-[10px] font-medium text-sidebar-foreground/60">
                  Ctrl B
                </kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export function BrandMark({ className }: { className?: string }) {
  // Mascote: um bem-te-vi (cabeça preta com a faixa branca, peito amarelo) num selo creme,
  // que fica legível nos dois temas.
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#fbf3dc" />
      <g transform="translate(2 3) scale(0.92)">
        <path d="M15 39 L1 53 L19 49 Z" fill="#6b4a2b" />
        <ellipse cx="29" cy="40" rx="19" ry="15" fill="#7a5532" />
        <path
          d="M22 44 C24 54 44 58 50 46 C54 38 50 30 44 30 C36 30 28 34 22 44 Z"
          fill="#f4c430"
        />
        <path
          d="M20 36 C24 30 30 30 34 33"
          stroke="#5c3f22"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="42" cy="22" r="13" fill="#1d1d1b" />
        <path
          d="M54 17.5 C47 14.5 37 15 30.5 23"
          stroke="#fff"
          strokeWidth="3.4"
          fill="none"
          strokeLinecap="round"
        />
        <path d="M41 32 C45 35 51 34 53 30 C49 29.5 45 30 41 32 Z" fill="#fff" />
        <circle cx="46.5" cy="23" r="2.2" fill="#fff" />
        <circle cx="47" cy="23.2" r="1.2" fill="#1d1d1b" />
        <path d="M53.5 21.5 L63 24.5 L53.5 27.5 Z" fill="#1d1d1b" />
      </g>
    </svg>
  );
}
