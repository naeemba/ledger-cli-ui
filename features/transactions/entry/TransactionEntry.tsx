'use client';

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useReducer,
  useState,
} from 'react';
import { toast } from 'sonner';
import type { SubmitAction, TransactionActionState } from '../actions';
import { saveErrorMessage } from '../saveErrorMessage';
import { FormLens } from './FormLens';
import { RawLens } from './RawLens';
import { TabBar } from './TabBar';
import { TypeLens } from './TypeLens';
import { draftReducer, initDraft, serializeDraftJson } from './draftReducer';
import { type ShownLines, writerOfLines } from './typeLensState';
import { detectType, typeLensRefusal } from './types/registry';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import SaveAsTemplateButton from '@/features/templates/SaveAsTemplateButton';
import type { TemplateDraft } from '@/lib/templates/schema';
import { droppedBalanceCheck } from '@/lib/transactions/balanceChecks';
import {
  type TabId,
  TAB_LABELS,
  normalizeTabOrder,
} from '@/lib/transactions/entryTabs';
import type { TransactionDraft } from '@/lib/transactions/schema';
import { useRouter } from 'next/navigation';

export type TransactionEntryProps = {
  accounts: string[];
  payees: string[];
  defaultCurrency: string;
  /** Commodities already used in the journal, for currency autocomplete. */
  currencies?: string[];
  mode?: 'create' | 'edit';
  // `date` is optional on the prop so server-side template prefill can omit it
  // and let the client compute today's date in the user's local timezone.
  initialDraft?: Omit<TransactionDraft, 'date'> & { date?: string };
  uid?: string;
  expectedFingerprint?: string;
  submitAction: SubmitAction;
  templateMissing?: boolean;
  tabOrder?: TabId[];
  usesDecimalComma?: boolean;
};

const todayISO = (): string => {
  const d = new Date();
  const tzOffset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
};

const initialState: TransactionActionState = { ok: false };

/** The field errors FormLens renders inline, beside their fields. */
const FORM_LENS_FIELDS = new Set(['date', 'payee', 'note', 'postings']);

/** What "Save & add another" carries into the next entry. */
type CarriedOver = { date: string; type: string | null };

const TransactionEntry = ({
  accounts,
  payees,
  defaultCurrency,
  currencies = [],
  mode,
  initialDraft,
  uid,
  expectedFingerprint,
  submitAction,
  templateMissing,
  tabOrder,
  usesDecimalComma,
}: TransactionEntryProps) => {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(
    submitAction,
    initialState
  );

  const [draft, dispatch] = useReducer(draftReducer, undefined, () =>
    initDraft(
      { ...initialDraft, date: initialDraft?.date || todayISO() },
      defaultCurrency
    )
  );

  const orderedTabs = normalizeTabOrder(tabOrder);
  const tabs = orderedTabs.map((id) => ({ id, label: TAB_LABELS[id] }));

  const [active, setActive] = useState<string>(() =>
    mode === 'edit' && !detectType(draft) ? 'form' : orderedTabs[0]
  );
  const [rawError, setRawError] = useState<string | null>(null);
  // Bumped by resetForm to remount the active lens. Each lens seeds local
  // useState from the draft only at mount (RawLens text, TypeLens picked, the
  // type forms' field state), so a plain draft replace leaves that state stale
  // after "Save & add another". Remounting re-seeds it all from the fresh draft.
  const [resetKey, setResetKey] = useState(0);
  // The type the Types tab opens an empty draft in after "Save & add another":
  // the one just saved, so a batch of transfers stays on Transfer.
  const [keptType, setKeptType] = useState<string | null>(null);
  const [lastShown, setLastShown] = useState<ShownLines | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  // Set by the "Save & add another" button to the date and type the next
  // entry keeps, so the success effect resets the form in place instead of
  // navigating away. Cleared after each save.
  const saveAndAddAnother = useRef<CarriedOver | null>(null);

  const resetForm = useCallback(
    ({ date, type }: CarriedOver) => {
      dispatch({
        type: 'replaceAll',
        state: initDraft({ date }, defaultCurrency),
      });
      setKeptType(type);
      setRawError(null);
      setResetKey((k) => k + 1);
    },
    [defaultCurrency]
  );

  useEffect(() => {
    // Capture and clear on every settled result. If a "Save & add another"
    // submit fails, leaving the ref set would make the next Enter-key submit
    // reset in place instead of redirecting — contradicting the documented
    // "Enter defaults to redirect" contract.
    const addAnother = saveAndAddAnother.current;
    saveAndAddAnother.current = null;
    if (!state?.ok) return;
    if (mode === 'edit') {
      toast.success('Transaction updated');
      router.push('/transactions');
      router.refresh();
      return;
    }
    toast.success('Transaction saved');
    if (addAnother) {
      resetForm(addAnother);
      router.refresh();
      return;
    }
    router.push('/');
    router.refresh();
  }, [state, router, mode, resetForm]);

  useEffect(() => {
    if (templateMissing) {
      toast.error('Template not found — starting from scratch');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const balanceKind = draft.balance().kind;
  // An edit may not drop a balance check the entry had, from any lens (the
  // edit path refuses it too; only Raw may remove one); a typed form has
  // refusals of its own.
  const startingPostings = initialDraft?.postings ?? [];
  const saveRefusal =
    (mode === 'edit'
      ? droppedBalanceCheck(startingPostings, draft.postings, {
          editedInRaw: active === 'raw',
        })
      : null) ??
    (active === 'types'
      ? typeLensRefusal(lastShown?.writtenBy ?? null, draft, startingPostings)
      : null);
  const canSubmit =
    !isPending &&
    draft.date !== '' &&
    draft.payee.trim() !== '' &&
    draft.postings.every((p) => p.account.trim() !== '') &&
    (balanceKind === 'balanced' || balanceKind === 'auto-balance') &&
    !(active === 'raw' && rawError !== null) &&
    saveRefusal === null;

  const templateDraft: TemplateDraft = draft.toTemplate();
  const canSaveTemplate =
    draft.payee.trim() !== '' &&
    draft.postings.filter((p) => p.account.trim() !== '').length >= 2;

  const fieldErrors = state?.fieldErrors;
  // The Raw and Types lenses render no field errors, so a refusal keyed only
  // by field (a bare amount's "Currency is required") would show nothing.
  // The Form lens shows some inline; the alert leaves those out.
  const notShownInline = Object.fromEntries(
    Object.entries(fieldErrors ?? {}).filter(
      ([key]) => active !== 'form' || !FORM_LENS_FIELDS.has(key)
    )
  );
  const allShownInline =
    Object.keys(fieldErrors ?? {}).length > 0 &&
    Object.keys(notShownInline).length === 0;
  const saveError =
    state === initialState || state.ok || (allShownInline && !state.formError)
      ? null
      : saveErrorMessage({ ...state, fieldErrors: notShownInline });

  return (
    <Card>
      <CardContent>
        <form ref={formRef} action={formAction} className="flex flex-col gap-6">
          <input
            type="hidden"
            name="draft"
            value={serializeDraftJson(
              draft,
              mode === 'edit' ? 'edit' : 'create'
            )}
          />
          {mode === 'edit' && uid && (
            <input type="hidden" name="uid" value={uid} />
          )}
          {mode === 'edit' && expectedFingerprint && (
            <input
              type="hidden"
              name="expectedFingerprint"
              value={expectedFingerprint}
            />
          )}

          <input type="hidden" name="editedIn" value={active} />

          <TabBar tabs={tabs} active={active} onSelect={setActive} />

          {active === 'types' && (
            <TypeLens
              key={resetKey}
              draft={draft}
              dispatch={dispatch}
              accounts={accounts}
              payees={payees}
              defaultCurrency={defaultCurrency}
              currencies={currencies}
              emptyType={keptType}
              startingPostings={startingPostings}
              lastShown={lastShown}
              onLinesShown={setLastShown}
            />
          )}

          {saveRefusal && (
            <Alert variant="destructive">
              <AlertDescription>{saveRefusal}</AlertDescription>
            </Alert>
          )}

          {active === 'form' && (
            <FormLens
              draft={draft}
              dispatch={dispatch}
              accounts={accounts}
              payees={payees}
              defaultCurrency={defaultCurrency}
              currencies={currencies}
              fieldErrors={fieldErrors}
            />
          )}

          {active === 'raw' && (
            <RawLens
              key={resetKey}
              draft={draft}
              dispatch={dispatch}
              onError={setRawError}
              accounts={accounts}
              payees={payees}
              commodities={currencies}
              usesDecimalComma={usesDecimalComma}
            />
          )}

          {state?.formError ===
          'This transaction was modified somewhere else.' ? (
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{state.formError} Reload to see the latest version.</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => router.refresh()}
                >
                  Reload
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            saveError && (
              <Alert variant="destructive">
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-xs text-muted-foreground">
              {mode === 'edit'
                ? 'Rewrites the original block in its source file.'
                : "Appended to your journal's main file."}
            </span>
            <div className="flex items-center gap-2">
              <SaveAsTemplateButton
                draft={templateDraft}
                disabled={!canSaveTemplate}
              />
              {mode !== 'edit' && (
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!canSubmit}
                  onClick={() => {
                    saveAndAddAnother.current = {
                      date: draft.date,
                      type: writerOfLines(draft, lastShown),
                    };
                  }}
                >
                  {isPending ? 'Saving…' : 'Save & add another'}
                </Button>
              )}
              <Button
                type="submit"
                disabled={!canSubmit}
                onClick={() => {
                  saveAndAddAnother.current = null;
                }}
              >
                {isPending
                  ? 'Saving…'
                  : mode === 'edit'
                    ? 'Save changes'
                    : 'Add transaction'}
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

export default TransactionEntry;
