import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalLayout } from '@/lib/journal/repository';
import type { CommodityPriceRow } from '@/lib/prices/formatter';

// Every caller that runs ledger, each with a guard that refuses: the run must
// stop before ledger spawns, after the guard judged the owner's own files.
const { assertJournalConfined, execFile } = vi.hoisted(() => ({
  assertJournalConfined: vi.fn(),
  execFile: vi.fn(),
}));

vi.mock('child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('child_process')>()),
  execFile,
}));
vi.mock('@/lib/journal/confinement', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/journal/confinement')>()),
  assertJournalConfined,
}));

const layout = {
  dir: '/journals/u1',
  mainFile: 'main.ledger',
  mainPath: '/journals/u1/main.ledger',
  priceDbPath: '/journals/u1/generated-prices.ledger',
  userPriceDbPath: '/journals/u1/price-db.ledger',
} as JournalLayout;
const allFiles = [layout.mainPath, layout.priceDbPath, layout.userPriceDbPath];
const ownerFiles = [layout.mainPath, undefined, layout.userPriceDbPath];

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'u1' }),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  rateLimit: () => ({ allowed: true }),
}));
vi.mock('next/cache', () => ({ unstable_cache: (run: unknown) => run }));
vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('@/lib/journal', () => ({
  journalRepository: {
    ensureLayout: async () => layout,
    ensureLayoutCached: async () => layout,
    pullAndResolveLayout: async () => ({ fingerprint: 'f', layout }),
  },
}));

const REFUSAL = 'main.ledger, line 1: refused';

beforeEach(async () => {
  const { RefusedJournalDirectiveError } =
    await import('@/lib/journal/confinement');
  assertJournalConfined.mockReset();
  assertJournalConfined.mockRejectedValue(
    new RefusedJournalDirectiveError(REFUSAL)
  );
  execFile.mockReset();
});

const refused = expect.objectContaining({ message: REFUSAL });

describe.each([
  {
    caller: 'runLedger',
    run: async () => (await import('./runLedger')).default(['bal']),
    judged: allFiles,
  },
  {
    caller: 'runLedgerForUser',
    run: async () => {
      const { runLedgerForUser } = await import('./runLedgerForUser');
      const { journalRepository } = await import('@/lib/journal');
      return runLedgerForUser(
        'u1',
        ['bal'],
        journalRepository as unknown as Parameters<typeof runLedgerForUser>[2]
      );
    },
    judged: allFiles,
  },
  {
    caller: 'verifyJournalParseable',
    run: async () => {
      const { verifyJournalParseable } = await import('@/lib/journal/verify');
      return verifyJournalParseable(...(allFiles as [string]));
    },
    judged: allFiles,
    result: { ok: false, message: REFUSAL },
  },
  {
    caller: 'the command console',
    run: async () => {
      const { runLedgerCommandAction } =
        await import('@/features/advanced/actions/runLedgerCommand');
      return runLedgerCommandAction('balance');
    },
    judged: allFiles,
    result: expect.objectContaining({ ok: false, stderr: REFUSAL }),
  },
  {
    caller: 'the monthly check preview',
    run: async () => {
      const { previewMonthlyCheck } =
        await import('@/features/monthlyCheck/preview');
      const draft = {
        date: '2026-01-01',
        payee: 'Monthly check',
        status: 'none' as const,
        note: '',
        postings: [],
      };
      const files = { readFile: async () => '' };
      return previewMonthlyCheck(files, 'u1', layout, [draft], []);
    },
    judged: ownerFiles,
  },
  {
    caller: 'the monthly check books',
    run: async () => {
      const { loadBookBalances } =
        await import('@/features/monthlyCheck/bookBalances');
      const files = { readFile: async () => '' };
      return loadBookBalances(files, 'u1', layout, '2026-01-01');
    },
    judged: ownerFiles,
  },
  {
    caller: 'the split bill probe',
    run: async () => {
      const { settleSplitBill } = await import('@/lib/journal/recurringEntry');
      return settleSplitBill(layout, [
        { account: 'Expenses:Food', amount: '30', currency: 'USD' },
        { account: 'Assets:Cash', amount: '', currency: 'USD' },
        { account: 'Assets:Bank', amount: '-10', currency: 'USD' },
      ]);
    },
    judged: ownerFiles,
  },
  {
    caller: 'the owner price probe',
    run: async () => {
      const { dropOwnerOverridden } =
        await import('@/lib/prices/journalDeclarations');
      const rows = [{ symbol: 'BTC', quote: 'USD' }] as CommodityPriceRow[];
      const repository = { readFile: async () => 'P 2026/01/01 BTC 1 USD\n' };
      return dropOwnerOverridden(
        repository as unknown as Parameters<typeof dropOwnerOverridden>[0],
        layout,
        (symbol) => symbol,
        rows
      );
    },
    judged: [layout.userPriceDbPath, undefined, undefined],
    // Logged and left unfiltered: the real run meets the same refusal.
    result: [{ symbol: 'BTC', quote: 'USD' }],
  },
])('$caller', ({ run, judged, result }) => {
  it("judges the owner's files and never spawns ledger", async () => {
    if (result) await expect(run()).resolves.toEqual(result);
    else await expect(run()).rejects.toEqual(refused);
    expect(assertJournalConfined).toHaveBeenCalledWith(...judged);
    expect(execFile).not.toHaveBeenCalled();
  });
});

describe('the command console once the guard passes', () => {
  it('hands its timeout and output cap to execFile', async () => {
    assertJournalConfined.mockResolvedValue(undefined);
    execFile.mockImplementation((...call: unknown[]) =>
      (call.at(-1) as (error: null, result: object) => void)(null, {
        stdout: '',
        stderr: '',
      })
    );
    const { runLedgerCommandAction } =
      await import('@/features/advanced/actions/runLedgerCommand');
    await runLedgerCommandAction('balance');
    const [binary, args, options] = execFile.mock.calls[0];
    expect(binary).toMatch(/^ledger$/);
    expect(args.at(-1)).toBe('balance');
    expect(args.slice(0, 2)).toEqual(['--init-file', '/dev/null']);
    expect(options).toEqual(
      expect.objectContaining({ timeout: 20_000, maxBuffer: 4 * 1024 * 1024 })
    );
  });
});

describe('withLedgerJournal', () => {
  it('judges its own throwaway journal when it names no owner', async () => {
    const { withLedgerJournal } = await import('./withLedgerJournal');
    let journal = '';
    await expect(
      withLedgerJournal('', (run, path) => {
        journal = path;
        return run(['bal']);
      })
    ).rejects.toEqual(refused);
    expect(assertJournalConfined).toHaveBeenCalledWith(
      journal,
      undefined,
      undefined
    );
    expect(execFile).not.toHaveBeenCalled();
  });
});
