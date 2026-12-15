'use client';

import { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';

export interface MultiSelectOption {
  value: string;
  label: string;
  hint?: string;
  /** Optional readable value to persist in the URL instead of the raw id. */
  urlValue?: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  disabled?: boolean;
}

export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder,
  searchPlaceholder = 'Search...',
  emptyText = 'No results.',
  className,
  disabled = false,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const selectedSet = new Set(selected);

  const toggle = (value: string) => {
    if (disabled) return;
    if (selectedSet.has(value)) {
      onChange(selected.filter((item) => item !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const triggerLabel =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? options.find((option) => option.value === selected[0])?.label ?? placeholder
        : `${selected.length} selected`;

  return (
    <Popover open={open} onOpenChange={(next) => setOpen(disabled ? false : next)}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            'h-9 justify-between gap-2 rounded-lg px-3 text-xs font-normal transition-all duration-200 hover:border-foreground/20 hover:bg-accent/40',
            selected.length > 0 && 'border-primary/40 bg-primary/5 text-foreground hover:bg-primary/10',
            open && 'border-primary/50 ring-2 ring-primary/15',
            className
          )}
        >
          <span className="truncate">{triggerLabel}</span>
          <span className="flex shrink-0 items-center gap-1">
            {selected.length > 0 && (
              <Badge variant="secondary" className="h-4 bg-primary/15 px-1.5 text-[10px] font-semibold text-primary">
                {selected.length}
              </Badge>
            )}
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200',
                open && 'rotate-180'
              )}
            />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(17rem,calc(100vw-1.5rem))] p-0" align="start">
        <Command>
          {options.length > 5 && <CommandInput placeholder={searchPlaceholder} />}
          <CommandList className="p-1">
            <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">{emptyText}</CommandEmpty>
            <CommandGroup className="p-0">
              {selected.length > 0 && (
                <CommandItem
                  value="__clear__"
                  onSelect={() => !disabled && onChange([])}
                  className="mb-0.5 border-b border-border/60 rounded-b-none pb-2"
                >
                  <span className="mr-2 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-border text-muted-foreground">
                    <X className="h-3 w-3" />
                  </span>
                  <span className="text-muted-foreground">Clear selection</span>
                </CommandItem>
              )}
              {options.map((option) => {
                const isSelected = selectedSet.has(option.value);
                return (
                  <CommandItem
                    key={option.value}
                    value={`${option.label} ${option.value}`}
                    onSelect={() => toggle(option.value)}
                  >
                    <span
                      className={cn(
                        'mr-2 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                        isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                      )}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {option.hint && (
                      <span className="ml-2 shrink-0 text-[10px] tabular-nums text-muted-foreground">{option.hint}</span>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
