// @vitest-environment happy-dom
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi, onTestFinished } from 'vitest';
import { getFixBalancePreview } from '../actions/getFixBalancePreview';
import { FixBalancePreviewLine } from './FixBalancePreviewLine';
import { JournalRepository } from '@/lib/journal/repository';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { screen } from '@testing-library/dom';

vi.mock('../actions/getFixBalancePreview', () => ({
  getFixBalancePreview: vi.fn(),
}));
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => ({ id: 'someone' }),
}));
const repository = vi.hoisted(() => ({
  current: undefined as unknown as JournalRepository,
}));
vi.mock('@/lib/journal', () => ({
  get journalRepository() {
    return repository.current;
  },
}));

/** Has the preview read `journal` with the real action and the real ledger. */
const readFromJournal = async (journal: string) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'fix-line-'));
  onTestFinished(() => fs.rm(directory, { recursive: true, force: true }));
  const mainPath = path.join(directory, 'main.ledger');
  await fs.writeFile(mainPath, journal);
  const layout = {
    dir: directory,
    mainFile: 'main.ledger',
    mainPath,
    priceDbPath: null,
    userPriceDbPath: null,
  };
  repository.current = new JournalRepository(null as never);
  repository.current.getLayout = async () => layout;
  repository.current.pullAndResolveLayout = async () => ({
    fingerprint: '',
    layout,
  });
  const actual = await vi.importActual<
    typeof import('../actions/getFixBalancePreview')
  >('../actions/getFixBalancePreview');
  vi.mocked(getFixBalancePreview)
    .mockReset()
    .mockImplementation(actual.getFixBalancePreview);
};

const html = (account: string, date = '2026-01-03') =>
  renderToStaticMarkup(
    <FixBalancePreviewLine
      account={account}
      targetAmount="100"
      targetCurrency="USD"
      date={date}
    />
  );

describe('FixBalancePreviewLine', () => {
  it('asks for an account before there is one', () => {
    expect(html('  ')).toContain('Enter an account');
  });

  it('asks for a date when it is cleared', () => {
    expect(html('Assets:Cash', '')).toContain('Enter a date');
  });

  it('says it is reading once there is an account', () => {
    expect(html('Assets:Cash')).toContain('Reading the balance');
  });

  it.each([
    ['a new entry', undefined, 'Balance on 2026-01-03: 10.00 USD'],
    [
      'a saved entry',
      '01ARZ3NDEKTSV4RRFFQ69G5FAB',
      'Balance on 2026-01-03, without this entry: 10.00 USD',
    ],
  ])('says what the balance counts for %s', async (_, editedUid, text) => {
    vi.mocked(getFixBalancePreview)
      .mockReset()
      .mockResolvedValue({
        before: ['10.00 USD'],
        adjustment: null,
        children: null,
        unbookable: null,
      });
    await renderInDom(
      <FixBalancePreviewLine
        account="Assets:Cash"
        targetAmount=""
        targetCurrency="USD"
        date="2026-01-03"
        editedUid={editedUid}
      />
    );
    await act(() =>
      vi.waitFor(() => expect(getFixBalancePreview).toHaveBeenCalled())
    );
    expect(screen.getByText(text)).toBeTruthy();
  });

  // ledger takes an assignment as met when the gap rounds to zero at the
  // commodity's decimals, so it would book nothing for 0.004 BTC.
  it('warns of the gap when 0.906 BTC is typed for a booked 0.91 BTC', async () => {
    await readFromJournal(
      [
        'commodity BTC',
        '    format BTC 1.00',
        '',
        '2026/01/01 Opening',
        '    Assets:Wallet                    BTC 0.91',
        '    Equity:Opening',
        '',
      ].join('\n')
    );
    await renderInDom(
      <FixBalancePreviewLine
        account="Assets:Wallet"
        targetAmount="0.906"
        targetCurrency="BTC"
        date="2026-01-03"
      />
    );
    await act(() =>
      vi.waitFor(() => expect(getFixBalancePreview).toHaveResolved(), {
        timeout: 4000,
      })
    );
    const warning = screen.getByRole('alert').textContent;
    expect(warning).toContain('BTC -0.004');
    expect(warning).toMatch(/raise the decimals of BTC/i);
    expect(screen.queryByText(/Implied adjustment/)).toBeNull();
  });
});
