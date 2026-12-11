// features/transactions/RawEditBody.tsx
'use client';

import { useEffect, useReducer, useState, useTransition } from 'react';
import type { LoadedTransaction } from './actions';
import { RawLens } from './entry/RawLens';
import { draftReducer, initDraft, type DraftState } from './entry/draftReducer';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

// The edit dialog's Raw view. With lockedText it shows the entry read-only and
// keeps Save off, for an entry the server would refuse to save.
export function RawEditBody({
  title,
  saveLabel,
  loaded,
  seed,
  seedDirty,
  notice,
  lockedText,
  onSave,
  onDone,
  onDirtyChange,
}: {
  title: string;
  saveLabel: string;
  loaded: LoadedTransaction;
  seed?: DraftState;
  seedDirty: boolean;
  notice?: string;
  // Shown read-only in place of the editor, with Save off.
  lockedText?: string;
  onSave: (draft: DraftState) => Promise<{ ok: boolean; formError?: string }>;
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
      else setError(result.formError ?? 'Could not save.');
    });

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      {lockedText === undefined ? (
        <RawLens
          draft={draft}
          dispatch={dispatch}
          onError={setRawError}
          onEditedChange={setTextEdited}
          accounts={loaded.accounts}
          payees={loaded.payees}
          commodities={loaded.currencies}
        />
      ) : (
        <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-sm">
          {lockedText}
        </pre>
      )}
      {notice && (
        <Alert variant={lockedText === undefined ? 'default' : 'destructive'}>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter showCloseButton>
        <Button
          onClick={save}
          disabled={pending || rawError !== null || lockedText !== undefined}
        >
          {pending ? 'Saving…' : saveLabel}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
