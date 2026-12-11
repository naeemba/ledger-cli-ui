import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Combobox from './Combobox';
import { freeTextFilter } from './freeTextFilter';

// The phone path renders CommandDialog even when closed, so its props can be
// read without opening anything.
const { dialog } = vi.hoisted(() => ({
  dialog: { filter: undefined as unknown },
}));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));
vi.mock('@/components/ui/command', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Command: Pass,
    CommandEmpty: Pass,
    CommandGroup: Pass,
    CommandInput: () => null,
    CommandItem: Pass,
    CommandList: Pass,
    CommandDialog: (props: {
      filter?: unknown;
      children?: React.ReactNode;
    }) => {
      dialog.filter = props.filter;
      return <>{props.children}</>;
    },
  };
});

describe('Combobox on a phone', () => {
  it('ranks with freeTextFilter, so an existing match beats "Use …"', () => {
    renderToStaticMarkup(
      <Combobox value="" onChange={() => {}} options={['Assets:Bank']} />
    );
    expect(dialog.filter).toBe(freeTextFilter);
  });
});
