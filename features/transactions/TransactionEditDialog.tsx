// features/transactions/TransactionEditDialog.tsx
'use client';

import { useEffect, useReducer, useState, useTransition } from 'react';
import { QuickTypeForm } from './QuickTypeForm';
import {
  loadTransactionForEditAction,
  type LoadedTransaction,
} from './actions';
import { asDuplicate } from './duplicateDraft';
import { pickEditSurface, type EditSurface } from './editSurface';
import {
  closeEditTransaction,
  useEditTransactionTarget,
  type EditTransactionTarget,
} from './editTransactionStore';
import { RawLens } from './entry/RawLens';
import { draftReducer, initDraft, type DraftState } from './entry/draftReducer';
import { saveDialogDraft } from './saveDialogDraft';
import { useDiscardGuard } from './useDiscardGuard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  unreadableCopyMessage,
  unreadableLineMessage,
} from '@/lib/journal/unreadableEntry';
import { useRouter } from 'next/navigation';

// Every place the dialog reads differently for a copy, in one spot.
const WORDING: Record<
  EditTransactionTarget['mode'],
  {
    discard: { title: string; description: string };
    typeTitle?: (label: string) => string;
    rawTitle: string;
    saveLabel: string;
    // Said when a line of the entry did not parse, naming it.
    unreadable: (line: string) => string;
  }
> = {
  edit: {
    discard: {
      title: 'Discard your changes?',
      description: 'The saved transaction stays as it was.',
    },
    rawTitle: '✏️ Edit transaction',
    saveLabel: 'Save changes',
    unreadable: unreadableLineMessage,
  },
  duplicate: {
    discard: {
      title: 'Discard this copy?',
      description: 'Nothing is saved. The original stays as it was.',
    },
    typeTitle: (label) => `📋 Duplicate ${label.toLowerCase()}`,
    rawTitle: '📋 Duplicate transaction',
    saveLabel: 'Save copy',
    unreadable: unreadableCopyMessage,
  },
};

/**
 * One globally-mounted dialog that edits a transaction through the same
 * simplified forms used to create one. Opened from any row via the edit store;
 * routes detected simple shapes to QuickTypeForm and everything else to Raw.
 * In duplicate mode it opens pre-filled from the row and saves a new entry.
 */
export default function TransactionEditDialog() {
  const target = useEditTransactionTarget();
  // The target turns null as soon as the dialog starts closing. Keep the last
  // mode so the wording does not flip back to "edit" during the fade-out.
  const [lastMode, setLastMode] =
    useState<EditTransactionTarget['mode']>('edit');
  if (target && target.mode !== lastMode) setLastMode(target.mode);
  const wording = WORDING[lastMode];
  const formKey = target ? `${target.mode}:${target.uid}` : '';
  const guard = useDiscardGuard(closeEditTransaction, wording.discard);
  const router = useRouter();
  const [loaded, setLoaded] = useState<LoadedTransaction | null>(null);
  const [surface, setSurface] = useState<EditSurface | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    // Reset on every target change, not just →null: a direct A→B switch must
    // clear A's loaded/surface, else B renders A's field values inside B's spec
    // (QuickTypeForm's key stays uid=B, so useState never re-seeds mid-load).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoaded(null);
    setSurface(null);
    setNotFound(false);
    if (!target) return;
    let cancelled = false;
    loadTransactionForEditAction(target.uid).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setNotFound(true);
        return;
      }
      const ready = target.mode === 'duplicate' ? asDuplicate(result) : result;
      const draft = initDraft(ready.draft, ready.defaultCurrency);
      setLoaded(ready);
      // Even a copy stays out of the forms: they would show it without the line.
      setSurface(pickEditSurface(draft, ready.unreadable));
    });
    return () => {
      cancelled = true;
    };
  }, [target]);

  const onSave = async (draft: DraftState) => {
    if (!loaded || !target) return { ok: false as const };
    return saveDialogDraft(target, loaded, draft, () => router.refresh());
  };

  return (
    <>
      <Dialog open={target !== null} onOpenChange={guard.onOpenChange}>
        {target && !loaded && !notFound && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Loading…</DialogTitle>
            </DialogHeader>
          </DialogContent>
        )}

        {notFound && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Transaction not found</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              It may have been deleted or re-imported. Reload the list.
            </p>
          </DialogContent>
        )}

        {loaded && surface?.kind === 'type' && (
          <QuickTypeForm
            key={formKey}
            title={wording.typeTitle?.(surface.spec.label)}
            saveLabel={wording.saveLabel}
            spec={surface.spec}
            accounts={loaded.accounts}
            defaultCurrency={loaded.defaultCurrency}
            initialFields={surface.fields}
            onSave={onSave}
            onSwitchToRaw={(draft, dirty) =>
              setSurface({ kind: 'raw', seed: draft, seedDirty: dirty })
            }
            onDone={guard.close}
            onDirtyChange={guard.setDirty}
          />
        )}

        {loaded && surface?.kind === 'raw' && (
          <RawEditBody
            key={formKey}
            title={wording.rawTitle}
            saveLabel={wording.saveLabel}
            loaded={loaded}
            seed={surface.seed}
            seedDirty={surface.seedDirty ?? false}
            notice={
              loaded.unreadable && wording.unreadable(loaded.unreadable.line)
            }
            // The server refuses any edit of the entry, so show it, not an editor.
            lockedText={
              lastMode === 'edit' ? loaded.unreadable?.text : undefined
            }
            onSave={onSave}
            onDone={guard.close}
            onDirtyChange={guard.setDirty}
          />
        )}
      </Dialog>
      {guard.confirmDialog}
    </>
  );
}

function RawEditBody({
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
