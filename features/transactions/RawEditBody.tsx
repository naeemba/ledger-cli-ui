// features/transactions/RawEditBody.tsx
'use client';

import { useEffect, useReducer, useState, useTransition } from 'react';
import type { LoadedTransaction, TransactionActionState } from './actions';
import { RawLens } from './entry/RawLens';
import { draftReducer, initDraft, type DraftState } from './entry/draftReducer';
import { saveErrorMessage } from './saveErrorMessage';
import { Button } from '@/components/ui/button';
import {
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** The edit dialog's Raw surface: the journal text of one transaction. */
export function RawEditBody({
  title,
  saveLabel,
  loaded,
  seed,
  seedDirty,
  onSave,
  onDone,
  onDirtyChange,
}: {
  title: string;
  saveLabel: string;
  loaded: LoadedTransaction;
  seed?: DraftState;
  seedDirty: boolean;
  onSave: (draft: DraftState) => Promise<TransactionActionState>;
  onDone: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [start] = useState(
    () => seed ?? initDraft(loaded.draft, loaded.defaultCurrency)
  );
  const [draft, dispatch] = useReducer(draftReducer, start);
  // Dirty when the type form handed over edits, or the raw text changed at
  // all, even while it does not parse yet.
  const [textEdited, setTextEdited] = useState(false);
  const dirty = seedDirty || textEdited;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const [rawError, setRawError] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await onSave(draft);
      if (result.ok) onDone();
      else setError(saveErrorMessage(result));
    });

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <RawLens
        draft={draft}
        dispatch={dispatch}
        onError={setRawError}
        onEditedChange={setTextEdited}
        accounts={loaded.accounts}
        payees={loaded.payees}
        commodities={loaded.currencies}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter showCloseButton>
        <Button onClick={save} disabled={pending || rawError !== null}>
          {pending ? 'Saving…' : saveLabel}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
