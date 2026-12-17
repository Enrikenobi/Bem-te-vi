import { Check, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchMunicipios } from "@/lib/municipio-url";
import { cn } from "@/lib/utils";

type Opcao = { id: string; nome: string; uf: string; populacao: number };

// Seletor com busca para listas grandes (5.570 municípios): só renderiza os
// primeiros resultados; sem busca mostra os mais populosos.
export function MunicipioPicker({
  municipios,
  value,
  onChange,
  allLabel,
  className,
  placeholder = "Escolha um município",
}: {
  municipios: Opcao[];
  value: string;
  onChange: (id: string) => void;
  // Quando definido, a opção "todos" aparece no topo com este texto.
  allLabel?: string;
  className?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = municipios.find((m) => m.id === value);
  const results = useMemo(() => {
    if (query.trim()) return searchMunicipios(municipios, query, 40);
    return [...municipios].sort((a, b) => b.populacao - a.populacao).slice(0, 20);
  }, [municipios, query]);

  const label = selected
    ? `${selected.nome} / ${selected.uf}`
    : value === "todos" && allLabel
      ? allLabel
      : placeholder;

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("h-10 w-full justify-between font-normal sm:w-64 md:h-9", className)}
        >
          <span className="truncate">{label}</span>
          <ChevronsUpDown aria-hidden className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0"
        align="start"
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Nome, nome/UF ou código IBGE"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>Nenhum município encontrado.</CommandEmpty>
            {allLabel && !query.trim() ? (
              <CommandGroup>
                <CommandItem value="todos" onSelect={() => pick("todos")}>
                  <Check
                    aria-hidden
                    className={cn("mr-2 h-4 w-4", value === "todos" ? "opacity-100" : "opacity-0")}
                  />
                  {allLabel}
                </CommandItem>
              </CommandGroup>
            ) : null}
            <CommandGroup heading={query.trim() ? "Resultados" : "Mais populosos"}>
              {results.map((m) => (
                <CommandItem key={m.id} value={m.id} onSelect={() => pick(m.id)}>
                  <Check
                    aria-hidden
                    className={cn("mr-2 h-4 w-4", value === m.id ? "opacity-100" : "opacity-0")}
                  />
                  <span className="truncate">{m.nome}</span>
                  <span className="ml-auto pl-2 text-xs text-muted-foreground">{m.uf}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
