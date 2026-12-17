import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export type SectionNavItem = {
  id: string;
  label: string;
};

/**
 * Barra de âncoras sticky logo abaixo da TopBar para páginas longas (município, estado).
 * Destaca automaticamente a seção visível na tela e rola horizontalmente no celular.
 */
export function StickySectionNav({
  items,
  ariaLabel = "Nesta página",
}: {
  items: SectionNavItem[];
  ariaLabel?: string;
}) {
  const [activeId, setActiveId] = useState<string>(items[0]?.id ?? "");

  useEffect(() => {
    if (!items.length || typeof IntersectionObserver === "undefined") return;
    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-112px 0px -65% 0px", threshold: 0 },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [items]);

  if (items.length < 2) return null;

  return (
    <nav
      aria-label={ariaLabel}
      className="sticky top-[67px] z-20 -mx-4 border-y border-border/70 bg-background/92 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:-mx-6 md:px-6 lg:-mx-10 lg:px-10"
    >
      <div className="scrollbar-none flex items-center gap-1.5 overflow-x-auto text-sm">
        {items.map((item) => {
          const ativo = activeId === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={() => setActiveId(item.id)}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 py-1 text-sm font-medium transition-colors",
                ativo
                  ? "border-primary/40 bg-accent text-accent-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:bg-card hover:text-foreground",
              )}
            >
              {item.label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
