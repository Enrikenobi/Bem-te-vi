import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, Github, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NAV_GROUPS, type NavGroup } from "@/lib/navigation";
import { REPO_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";

const CHAVE_GRUPOS = "bemtevi-menu-aberto";

function useIsMac() {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
  }, []);
  return isMac;
}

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

/**
 * No modo recolhido (icon rail), grupos recolhíveis abrem um flyout limpo ao passar o mouse
 * ou clicar, reduzindo o rail de 22 para 9 ícones sem jamais cortar itens da tela.
 */
function CollapsedGroupFlyout({
  group,
  isActive,
}: {
  group: NavGroup;
  isActive: (url: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ativo = group.items.some((item) => isActive(item.url));

  const cancelarFechamento = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const agendarFechamento = () => {
    cancelarFechamento();
    closeTimer.current = setTimeout(() => setOpen(false), 140);
  };

  useEffect(() => () => cancelarFechamento(), []);

  return (
    <SidebarMenuItem>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <SidebarMenuButton
            isActive={ativo}
            aria-label={group.label}
            aria-expanded={open}
            onMouseEnter={() => {
              cancelarFechamento();
              setOpen(true);
            }}
            onMouseLeave={agendarFechamento}
            className={cn(
              "relative rounded-xl text-sidebar-foreground transition-colors",
              "data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:ring-1 data-[active=true]:ring-primary/20",
            )}
          >
            <group.icon className="h-[18px] w-[18px]" />
            <span className="sr-only">{group.label}</span>
            {ativo && (
              <span
                aria-hidden
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary"
              />
            )}
          </SidebarMenuButton>
        </PopoverTrigger>
        <PopoverContent
          side="right"
          align="start"
          sideOffset={10}
          onMouseEnter={cancelarFechamento}
          onMouseLeave={agendarFechamento}
          className="w-64 rounded-xl border-border/80 bg-popover p-2 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {group.label}
            </span>
            <ChevronRight aria-hidden className="h-3.5 w-3.5 text-muted-foreground/60" />
          </div>
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const itemAtivo = isActive(item.url);
              return (
                <li key={item.url}>
                  <Link
                    to={item.url}
                    aria-current={itemAtivo ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                      itemAtivo
                        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                        : "text-popover-foreground/85 hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <item.icon
                      aria-hidden
                      className={cn(
                        "h-4 w-4 shrink-0",
                        itemAtivo ? "text-primary" : "text-muted-foreground",
                      )}
                    />
                    <span className="truncate">{item.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </PopoverContent>
      </Popover>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (url: string) =>
    url === "/" ? path === "/" : path === url || path.startsWith(`${url}/`);
  const { abertos, alternar } = useGruposAbertos();
  const { state, isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const soIcones = state === "collapsed" && !isMobile;
  const isMac = useIsMac();

  // Fecha o drawer mobile automaticamente sempre que a rota mudar.
  useEffect(() => {
    setOpenMobile(false);
  }, [path, setOpenMobile]);

  const fecharMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  const atalho = isMac ? "⌘B" : "Ctrl B";

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 shrink-0 flex-row items-center justify-between border-b border-sidebar-border px-3 py-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        {soIcones ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to="/"
                className="flex h-10 w-10 items-center justify-center rounded-xl transition-transform hover:scale-[1.03] focus-visible:outline-2"
                aria-label="Bem-te-vi — página inicial"
              >
                <BrandMark className="h-8 w-8 shrink-0" />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right" align="center">
              Bem-te-vi — página inicial
            </TooltipContent>
          </Tooltip>
        ) : (
          <Link
            to="/"
            onClick={fecharMobile}
            className="flex min-w-0 items-center gap-2.5 rounded-lg px-1 py-1 focus-visible:outline-2"
            aria-label="Bem-te-vi — página inicial"
          >
            <BrandMark className="h-8 w-8 shrink-0" />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[1.0625rem] font-bold text-foreground">
                Bem-te-<span className="text-primary">vi</span>
              </span>
              <span className="truncate text-xs text-sidebar-foreground/80">
                Dados públicos municipais
              </span>
            </div>
          </Link>
        )}

        {isMobile ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setOpenMobile(false)}
            aria-label="Fechar menu"
            className="h-10 w-10 shrink-0 rounded-xl text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <X className="h-5 w-5" />
          </Button>
        ) : null}
      </SidebarHeader>

      <SidebarContent className="py-1.5">
        {soIcones ? (
          <>
            {NAV_GROUPS.map((g, i) => {
              const ehFlyout = Boolean(g.recolhivel);
              return (
                <SidebarGroup key={g.id} className="px-2 py-1">
                  {i > 0 && !ehFlyout ? <SidebarSeparator className="mx-1 mb-2" /> : null}
                  {i === 1 ? <SidebarSeparator className="mx-1 mb-2" /> : null}
                  <SidebarMenu className="gap-1">
                    {ehFlyout ? (
                      <CollapsedGroupFlyout group={g} isActive={isActive} />
                    ) : (
                      g.items.map((item) => {
                        const ativo = isActive(item.url);
                        return (
                          <SidebarMenuItem key={item.url}>
                            <SidebarMenuButton
                              asChild
                              isActive={ativo}
                              tooltip={item.title}
                              className={cn(
                                "rounded-xl text-sidebar-foreground",
                                "data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:ring-1 data-[active=true]:ring-primary/20",
                              )}
                            >
                              <Link to={item.url} aria-current={ativo ? "page" : undefined}>
                                <item.icon className="h-[18px] w-[18px]" />
                                <span className="sr-only">{item.title}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })
                    )}
                  </SidebarMenu>
                </SidebarGroup>
              );
            })}
          </>
        ) : (
          NAV_GROUPS.map((g) => {
            const ativo = g.items.some((item) => isActive(item.url));
            const preferencia = abertos[g.label];
            const aberto =
              !g.recolhivel ||
              ativo ||
              (preferencia !== undefined ? preferencia : Boolean(g.defaultOpen));

            return (
              <SidebarGroup key={g.id} className="px-2.5 py-1">
                {g.recolhivel ? (
                  <SidebarGroupLabel asChild>
                    <button
                      type="button"
                      aria-expanded={aberto}
                      onClick={() => alternar(g.label, aberto)}
                      disabled={ativo}
                      title={ativo ? "Grupo da página atual" : undefined}
                      className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-foreground/60 transition-colors hover:text-sidebar-foreground disabled:cursor-default disabled:opacity-90"
                    >
                      <span>{g.label}</span>
                      {!ativo && (
                        <ChevronDown
                          aria-hidden
                          className={cn(
                            "h-3.5 w-3.5 transition-transform duration-200",
                            aberto && "rotate-180",
                          )}
                        />
                      )}
                    </button>
                  </SidebarGroupLabel>
                ) : (
                  <SidebarGroupLabel className="px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-foreground/60">
                    {g.label}
                  </SidebarGroupLabel>
                )}

                <div
                  className={cn(
                    "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
                    aberto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                  )}
                >
                  <SidebarGroupContent className="overflow-hidden">
                    <SidebarMenu className="gap-0.5 pt-0.5">
                      {g.items.map((item) => {
                        const itemAtivo = isActive(item.url);
                        return (
                          <SidebarMenuItem key={item.url}>
                            <SidebarMenuButton
                              asChild
                              isActive={itemAtivo}
                              className={cn(
                                "relative h-10 rounded-lg px-2.5 text-[0.9375rem] font-medium text-sidebar-foreground md:h-9",
                                "data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground",
                                "data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-[3px] data-[active=true]:before:rounded-full data-[active=true]:before:bg-primary",
                              )}
                            >
                              <Link
                                to={item.url}
                                onClick={fecharMobile}
                                aria-current={itemAtivo ? "page" : undefined}
                              >
                                <item.icon
                                  className={cn(
                                    "h-4 w-4",
                                    itemAtivo ? "text-primary" : "text-sidebar-foreground/75",
                                  )}
                                />
                                <span>{item.title}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </div>
              </SidebarGroup>
            );
          })
        )}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <SidebarMenu className="gap-1">
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Código aberto no GitHub"
              className="h-10 rounded-xl text-[13px] text-sidebar-foreground/75 hover:text-sidebar-foreground md:h-9"
            >
              <a href={REPO_URL} target="_blank" rel="noreferrer" onClick={fecharMobile}>
                <Github aria-hidden className="h-4 w-4" />
                <span className="truncate group-data-[collapsible=icon]:hidden">
                  Código aberto no GitHub
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {isMobile ? null : (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={toggleSidebar}
                tooltip={soIcones ? `Expandir menu (${atalho})` : `Recolher menu (${atalho})`}
                aria-label={soIcones ? "Expandir o menu" : "Recolher o menu"}
                className="h-9 rounded-xl text-[13px] text-sidebar-foreground/75 hover:text-sidebar-foreground"
              >
                {soIcones ? (
                  <PanelLeftOpen aria-hidden className="h-4 w-4" />
                ) : (
                  <PanelLeftClose aria-hidden className="h-4 w-4" />
                )}
                <span className="truncate group-data-[collapsible=icon]:hidden">Recolher menu</span>
                <kbd className="ml-auto rounded border border-sidebar-border px-1.5 py-0.5 text-[10px] font-medium text-sidebar-foreground/65 group-data-[collapsible=icon]:hidden">
                  {atalho}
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
