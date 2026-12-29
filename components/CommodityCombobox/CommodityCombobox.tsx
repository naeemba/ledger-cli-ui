'use client';

import { ChevronsUpDown } from 'lucide-react';
import * as React from 'react';
import {
  type Found,
  emptyListMessage,
  offersFreeText,
  rowsToShow,
} from './narrowSuggestions';
import { searchLabel } from '@/components/Combobox/searchLabel';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type {
  CommodityContext,
  CommoditySuggestion,
} from '@/features/currencies/actions';
import {
  loadCommodityContextAction,
  searchCommoditiesAction,
} from '@/features/currencies/actions';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

const NOTHING_FOUND: Found = { results: [], query: '' };

type Props = {
  /** Goes on the trigger, so a `<label htmlFor>` can name the picker. */
  'id'?: string;
  /** Names the picker where no visible label does. */
  'aria-label'?: string;
  'value': string;
  'onSelect': (suggestion: CommoditySuggestion) => void;
  'onFreeText'?: (raw: string) => void;
  'placeholder'?: string;
  'triggerClassName'?: string;
};

const CommodityCombobox = ({
  id,
  'aria-label': ariaLabel,
  value,
  onSelect,
  onFreeText,
  placeholder = 'Search commodities…',
  triggerClassName,
}: Props) => {
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);
  // State, not a ref: the search box's name is read off it while rendering.
  const [triggerElement, setTriggerElement] =
    React.useState<HTMLButtonElement | null>(null);
  const [query, setQuery] = React.useState('');
  // What the last search returned and the text it answered.
  const [found, setFound] = React.useState<Found>(NOTHING_FOUND);
  // The journal's own commodities: what the search on open, with nothing
  // typed, answers. Empty until it has.
  const [journal, setJournal] = React.useState<CommoditySuggestion[]>([]);
  const [isPending, startSearch] = React.useTransition();
  // Journal commodities + mappings are invariant while the picker is open, so
  // load them once and reuse across keystrokes rather than re-spawning the
  // `ledger commodities` subprocess and re-querying mappings on every search.
  const contextRef = React.useRef<CommodityContext | null>(null);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery('');
      setFound(NOTHING_FOUND);
      setJournal([]);
      contextRef.current = null;
    }
  };

  const commit = (suggestion: CommoditySuggestion) => {
    onSelect(suggestion);
    handleOpenChange(false);
  };

  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    // Fetch on open with an empty query too: that surfaces the user's own
    // journal commodities. Typed queries debounce; the initial load doesn't.
    const handle = setTimeout(
      () => {
        startSearch(async () => {
          const context =
            contextRef.current ??
            (contextRef.current = await loadCommodityContextAction());
          const results = await searchCommoditiesAction(trimmed, context);
          setFound({ results, query: trimmed });
          if (!trimmed) setJournal(results);
        });
      },
      trimmed ? 250 : 0
    );
    return () => clearTimeout(handle);
  }, [query, open]);

  const trimmedQuery = query.trim();
  // Until the search for this text answers, show the journal's commodities
  // that fit it rather than the rows for the old text: the highlighted first
  // row is what Enter picks.
  const displayedResults = rowsToShow(found, journal, trimmedQuery);
  // A currency the journal already has, typed in any case, is offered as that
  // row alone, with no "Use" row beside it. A coin that only shares the ticker
  // does not count, so the typed text can still be taken as it is. Until the
  // journal's list has arrived there is no "Use" row at all: the text cannot
  // be told from a currency the journal has.
  const canUseTyped = offersFreeText(journal, trimmedQuery);

  // The search for this text has not answered yet while the debounce runs,
  // before `isPending` turns on, so "No matches" would flash per keystroke.
  const emptyMessage = emptyListMessage(
    journal,
    isPending || found.query !== trimmedQuery
  );

  const label = searchLabel(triggerElement);

  const trigger = (
    <Button
      ref={setTriggerElement}
      id={id}
      aria-label={ariaLabel}
      type="button"
      variant="outline"
      role="combobox"
      aria-expanded={open}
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
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>{emptyMessage}</CommandEmpty>
        {displayedResults.length > 0 && (
          <CommandGroup>
            {displayedResults.map((suggestion) => (
              <CommandItem
                key={`${suggestion.kind}:${suggestion.symbol}:${suggestion.providerId ?? ''}`}
                value={`${suggestion.kind}:${suggestion.symbol}:${suggestion.providerId ?? ''}`}
                onSelect={() => commit(suggestion)}
              >
                <div className="flex flex-col gap-0.5">
                  <span>{suggestion.label}</span>
                  {suggestion.detail !== null && (
                    <span className="text-xs text-muted-foreground">
                      {suggestion.detail}
                    </span>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {onFreeText && canUseTyped && (
          <CommandGroup>
            <CommandItem
              value={`freetext:${trimmedQuery}`}
              onSelect={() => {
                onFreeText(trimmedQuery);
                handleOpenChange(false);
              }}
            >
              Use &quot;{trimmedQuery}&quot;
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </>
  );

  // On touch screens a floating popover is fragile: the soft keyboard reflows
  // the layout and Base UI's hardcoded "sloppy" touch dismissal closes the
  // popup mid-tap, discarding the search. A modal dialog keeps the input and
  // list anchored so the create-new affordance stays reachable. The Command
  // wrapper must carry shouldFilter={false} since results are pre-filtered by
  // the server action; inlining the dialog (rather than using CommandDialog)
  // is the only way to thread that prop through.
  if (isMobile) {
    return (
      <>
        {React.cloneElement(trigger, { onClick: () => setOpen(true) })}
        <Dialog open={open} onOpenChange={handleOpenChange}>
          <DialogContent
            className="top-1/3 translate-y-0 overflow-hidden rounded-xl! p-0"
            showCloseButton={false}
          >
            <DialogHeader className="sr-only">
              <DialogTitle>{placeholder}</DialogTitle>
              <DialogDescription>
                Search commodities or type a new value
              </DialogDescription>
            </DialogHeader>
            <Command label={label} shouldFilter={false}>
              {list}
            </Command>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent className="w-(--anchor-width) min-w-56 p-0" align="start">
        <Command label={label} shouldFilter={false}>
          {list}
        </Command>
      </PopoverContent>
    </Popover>
  );
};

export default CommodityCombobox;
