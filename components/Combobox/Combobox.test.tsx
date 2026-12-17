import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Combobox from './Combobox';
import { freeTextFilter } from './freeTextFilter';

// Both paths render their cmdk root even when closed, so its props can be
// read without opening anything.
const { device, received } = vi.hoisted(() => ({
  device: { isMobile: true },
  received: {
    dialogFilter: undefined as unknown,
    commandFilter: undefined as unknown,
  },
}));
vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => device.isMobile,
}));
vi.mock('@/components/ui/popover', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return { Popover: Pass, PopoverContent: Pass, PopoverTrigger: () => null };
});
vi.mock('@/components/ui/command', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Command: (props: { filter?: unknown; children?: React.ReactNode }) => {
      received.commandFilter = props.filter;
      return <>{props.children}</>;
    },
    CommandEmpty: Pass,
    CommandGroup: Pass,
    CommandInput: () => null,
    CommandItem: Pass,
    CommandList: Pass,
    CommandDialog: (props: {
      filter?: unknown;
      children?: React.ReactNode;
    }) => {
      received.dialogFilter = props.filter;
      return <>{props.children}</>;
    },
  };
});

const renderPicker = () =>
  renderToStaticMarkup(
    <Combobox
      aria-label="Account"
      value=""
      onChange={() => {}}
      options={['Assets:Bank']}
    />
  );

describe('Combobox ranks with freeTextFilter, so a match beats "Use …"', () => {
  it('on a phone', () => {
    device.isMobile = true;
    renderPicker();
    expect(received.dialogFilter).toBe(freeTextFilter);
  });

  it('on a desktop', () => {
    device.isMobile = false;
    renderPicker();
    expect(received.commandFilter).toBe(freeTextFilter);
  });
});
