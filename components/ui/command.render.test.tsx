// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CommandDialog, CommandInput } from './command';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

describe('CommandDialog, read by a screen reader', () => {
  it('names the search box after its title', async () => {
    await renderInDom(
      <CommandDialog open title="Search pages">
        <CommandInput placeholder="Search pages…" />
      </CommandDialog>
    );
    expect(screen.getByRole('combobox', { name: 'Search pages' })).toBeTruthy();
  });
});
