'use client';

import { ChevronsUpDown } from 'lucide-react';
import * as React from 'react';
import { FREE_TEXT_ITEM_VALUE, freeTextFilter } from './freeTextFilter';
import { freeTextOption } from './freeTextOption';
import { useSearchLabel } from './useSearchLabel';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

type Props = {
  /** Goes on the trigger, so a `<label htmlFor>` can name the picker. */
  'id'?: string;
  /** Names the picker where no visible label does. */
  'aria-label'?: string;
  'value': string;
  'onChange': (value: string) => void;
  'options': string[];
  'placeholder'?: string;
  'emptyMessage'?: string;
  'allowFreeText'?: boolean;
  /** What typed text becomes when picked as a new value; itself by default. */
  'freeTextValue'?: (typed: string) => string;
  /** Words the row offering that new value; undefined keeps `Use "…"`. */
  'freeTextLabel'?: (newValue: string, typed: string) => string | undefined;
  'triggerClassName'?: string;
};

const Combobox = ({
  id,
  'aria-label': ariaLabel,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  emptyMessage = 'No matches',
  allowFreeText = true,
  freeTextValue = (typed) => typed,
  freeTextLabel,
  triggerClassName,
}: Props) => {
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);
  const { triggerRef, label } = useSearchLabel();
  const [search, setSearch] = React.useState('');

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch('');
  };

  const commit = (next: string) => {
    onChange(next);
    handleOpenChange(false);
  };

  const trimmed = search.trim();
  const freeText = allowFreeText
    ? freeTextOption(trimmed, options, freeTextValue)
    : null;

  const trigger = (
    <Button
      ref={triggerRef}
      id={id}
      aria-label={ariaLabel}
      type="button"
      variant="outline"
      role="combobox"
      aria-expanded={open}
      // A capped trigger truncates a long value; the tooltip keeps it readable.
      title={value || undefined}
      className={cn(
        'w-full justify-between font-normal',
        !value && 'text-muted-foreground',
        triggerClassName
      )}
    >
      <span className="truncate">{value || placeholder}</span>
      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
    </Button>
  );

  const list = (
    <>
      <CommandInput
        placeholder={placeholder}
        value={search}
        onValueChange={setSearch}
      />
      <CommandList>
        <CommandEmpty>{emptyMessage}</CommandEmpty>
        <CommandGroup>
          {options.map((opt) => (
            <CommandItem key={opt} value={opt} onSelect={commit}>
              {opt}
            </CommandItem>
          ))}
          {/* In the options' own group: cmdk 1.1.1 re-sorts items only within
              a group, never groups. Sharing one lets freeTextFilter put it
              below an option holding the typed text unbroken and above one
              matching scattered letters. */}
          {freeText && (
            <CommandItem
              value={FREE_TEXT_ITEM_VALUE}
              onSelect={() => commit(freeText)}
            >
              {freeTextLabel?.(freeText, trimmed) ?? `Use "${freeText}"`}
            </CommandItem>
          )}
        </CommandGroup>
      </CommandList>
    </>
  );

  // On touch screens a floating popover is fragile: the soft keyboard reflows
  // the layout and Base UI's hardcoded "sloppy" touch dismissal closes the
  // popup mid-tap, discarding the search. A modal dialog keeps the input and
  // list anchored so the create-new affordance stays reachable. CommandDialog
  // supplies its own Command wrapper plus sr-only title/description, so the
  // trigger stays a sibling driven by the existing open state.
  if (isMobile) {
    return (
      <>
        {React.cloneElement(trigger, { onClick: () => setOpen(true) })}
        <CommandDialog
          open={open}
          onOpenChange={handleOpenChange}
          title={label}
          description="Search the list or type a new value"
          filter={freeTextFilter}
        >
          {list}
        </CommandDialog>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        aria-label={label}
        className="w-(--anchor-width) min-w-56 p-0"
        align="start"
      >
        <Command label={label} filter={freeTextFilter}>
          {list}
        </Command>
      </PopoverContent>
    </Popover>
  );
};

export default Combobox;
