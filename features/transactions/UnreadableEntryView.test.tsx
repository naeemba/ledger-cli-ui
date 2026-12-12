import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UnreadableEntryView } from './UnreadableEntryView';
import { parseJournalFile } from '@/lib/journal/parser';
import { unreadableEntryOf } from '@/lib/journal/unreadableEntry';

const LUNCH = [
  '2026-12-01 Lunch',
  '    Expenses:Food  10 KIRT',
  '    Assets:Cash  -10 KIRT  ; paid cash',
  '    Expenses:Tip  0 KIRT  ; note',
].join('\n');

const marked = (html: string) =>
  [...html.matchAll(/<mark[^>]*>([^<]*)<\/mark>/g)].map((match) => match[1]);

describe('UnreadableEntryView', () => {
  it('shows the entry as written and marks only the lines it cannot read', () => {
    const [lunch] = parseJournalFile('main.ledger', LUNCH);
    const entry = unreadableEntryOf(lunch)!;
    const html = renderToStaticMarkup(<UnreadableEntryView entry={entry} />);

    expect(marked(html)).toEqual([
      '    Assets:Cash  -10 KIRT  ; paid cash',
      '    Expenses:Tip  0 KIRT  ; note',
    ]);
    expect(html).toContain('aria-label="Line the editor cannot read"');
    // The readable lines come first, as written and unmarked, so the entry
    // can be added back as is.
    expect(html).toMatch(
      /<pre[^>]*>2026-12-01 Lunch\n {4}Expenses:Food {2}10 KIRT\n<mark/
    );
    expect(html).toContain(
      'This entry has a line the editor cannot read: &quot;Assets:Cash  -10 KIRT  ; paid cash&quot;'
    );
  });
});
