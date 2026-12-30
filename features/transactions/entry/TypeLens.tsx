// features/transactions/entry/TypeLens.tsx
'use client';

import React, { useEffect, useState } from 'react';
import { ExchangeForm } from './typeForms/ExchangeForm';
import { ExpenseForm } from './typeForms/ExpenseForm';
import { FixBalanceForm } from './typeForms/FixBalanceForm';
import { IncomeForm } from './typeForms/IncomeForm';
import { TransferForm } from './typeForms/TransferForm';
import type { TypeFormProps } from './typeForms/props';
import {
  initialPickForDraft,
  reopensBlankedEntry,
  resolveTypeLensState,
  type ShownType,
  typeChangeRefusal,
  writerOfLines,
} from './typeLensState';
import { fixBalanceAdapter } from './types/fixBalance';
import { TYPE_ADAPTERS } from './types/registry';
import { Button } from '@/components/ui/button';
import type { CheckedLine } from '@/lib/transactions/balanceChecks';

type Props = TypeFormProps & {
  /** The type an empty draft opens in, instead of the first one. */
  emptyType?: string | null;
  /** The postings the entry started with, whose balance checks a type
   *  change may not drop. */
  startingPostings?: readonly CheckedLine[];
  /** What this tab showed when it was last open. */
  lastShown?: ShownType | null;
  /** Told which type's form is open and which wrote the lines; the draft alone
   *  says neither. */
  onTypeShown?: (shown: ShownType) => void;
};

export function TypeLens(props: Props): React.JSX.Element {
  const {
    draft,
    emptyType,
    startingPostings,
    lastShown = null,
    onTypeShown,
    ...formProps
  } = props;
  const [writtenBy, setWrittenBy] = useState(() =>
    writerOfLines(draft, lastShown)
  );
  const [reopenedBlanked] = useState(() =>
    reopensBlankedEntry(draft, writtenBy)
  );
  const [picked, setPicked] = useState<string | null>(() =>
    initialPickForDraft(draft, emptyType)
  );

  const { selectedId, chipsDisabled } = reopenedBlanked
    ? { selectedId: null, chipsDisabled: true }
    : resolveTypeLensState(draft, picked);
  useEffect(
    () =>
      onTypeShown?.({ type: selectedId, postings: draft.postings, writtenBy }),
    [selectedId, draft.postings, writtenBy, onTypeShown]
  );
  const [switchRefusal, setSwitchRefusal] = useState<string | null>(null);

  const pick = (id: string) => {
    const refusal = typeChangeRefusal(id, selectedId, draft, startingPostings);
    setSwitchRefusal(refusal);
    if (refusal) return;
    setPicked(id);
    // Choosing Fix balance accepts the lines as a fix, whoever wrote them.
    if (id === fixBalanceAdapter.id) setWrittenBy(id);
  };

  const dispatchFromForm: TypeFormProps['dispatch'] = (action) => {
    setWrittenBy(selectedId);
    formProps.dispatch(action);
  };

  const renderForm = () => {
    const shared = { draft, ...formProps, dispatch: dispatchFromForm };
    switch (selectedId) {
      case 'expense':
        return <ExpenseForm key="expense" {...shared} />;
      case 'income':
        return <IncomeForm key="income" {...shared} />;
      case 'transfer':
        return <TransferForm key="transfer" {...shared} />;
      case 'exchange':
        return <ExchangeForm key="exchange" {...shared} />;
      case 'fix-balance':
        return <FixBalanceForm key="fix-balance" {...shared} />;
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        {TYPE_ADAPTERS.map((a) => (
          <Button
            key={a.id}
            type="button"
            size="sm"
            variant={selectedId === a.id ? 'default' : 'outline'}
            disabled={chipsDisabled}
            onClick={() => pick(a.id)}
          >
            <span aria-hidden className="mr-1">
              {a.icon}
            </span>
            {a.label}
          </Button>
        ))}
      </div>

      {switchRefusal && (
        <p role="alert" className="text-sm text-destructive">
          {switchRefusal}
        </p>
      )}

      {chipsDisabled ? (
        <p className="text-sm text-muted-foreground">
          This transaction&apos;s shape doesn&apos;t map to a quick type — edit
          it in the Form or Raw tab.
        </p>
      ) : selectedId === null ? (
        <p className="text-sm text-muted-foreground">
          Pick a type to start a guided entry.
        </p>
      ) : (
        renderForm()
      )}
    </div>
  );
}
