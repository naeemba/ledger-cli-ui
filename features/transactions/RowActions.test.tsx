import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import RowActions from './RowActions';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock('./actions', () => ({ deleteTransactionByUid: vi.fn() }));

describe('RowActions', () => {
  it('names its menu by the row it acts on', () => {
    const markup = renderToStaticMarkup(
      <RowActions uid="U1" payee="Coffee Shop" summary="Coffee Shop" />
    );
    expect(markup).toContain('aria-label="Actions for Coffee Shop"');
  });
});
