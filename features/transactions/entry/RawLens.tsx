'use client';

import { useEffect, useState } from 'react';
import { LedgerEditor } from './LedgerEditor';
import type { DraftState, DraftAction } from './draftReducer';
import { applyRawText, isRawTextEdited } from './rawLensLogic';
import { useDecimalMark } from '@/components/DecimalMark';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { formatTransaction } from '@/lib/transactions/schema';

export function RawLens({
  draft,
  dispatch,
  onError,
  onEditedChange,
  accounts = [],
  payees = [],
  commodities = [],
}: {
  draft: DraftState;
  dispatch: (action: DraftAction) => void;
  onError?: (error: string | null) => void;
  // Told whether the text differs from how it opened, parsed or not.
  onEditedChange?: (edited: boolean) => void;
  accounts?: string[];
  payees?: string[];
  commodities?: string[];
}) {
  // 1,234 typed here is then 1.234.
  const usesDecimalComma = useDecimalMark() === ',';
  const [openedText] = useState(() =>
    formatTransaction({ ...draft, postings: [...draft.postings] })
  );
  const [text, setText] = useState(openedText);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onError?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (value: string) => {
    setText(value);
    onEditedChange?.(isRawTextEdited(openedText, value, usesDecimalComma));
    const { error: nextError, action } = applyRawText(
      value,
      draft,
      usesDecimalComma
    );
    setError(nextError);
    onError?.(nextError);
    if (action) dispatch(action);
  };

  return (
    <div className="flex flex-col gap-2">
      <LedgerEditor
        value={text}
        onChange={onChange}
        accounts={accounts}
        payees={payees}
        commodities={commodities}
        usesDecimalComma={usesDecimalComma}
        aria-label="Transaction ledger text"
      />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
