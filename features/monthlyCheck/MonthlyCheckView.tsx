'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { previewMonthlyCheckAction, saveMonthlyCheckAction } from './actions';
import {
  DEFAULT_TARGET,
  type CheckedPlace,
  type DifferenceTarget,
  type LedgerAmount,
  type MonthlyCheckPreview,
} from './monthlyCheck';
import Combobox from '@/components/Combobox';
import { useDecimalMark } from '@/components/DecimalMark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TableScroll } from '@/components/ui/table';
import AmountInput from '@/features/transactions/AmountInput';
import { decimalsRefusal } from '@/features/transactions/AmountInput.util';
import DecimalsHint from '@/features/transactions/DecimalsHint';
import {
  AccountField,
  Field,
} from '@/features/transactions/entry/typeForms/fields';
import { dateSchema } from '@/lib/transactions/schema';
import { toISODate } from '@/utils/date';
import { useRouter } from 'next/navigation';

type Props = {
  balances: LedgerAmount[];
  /** Whether a check dated `booksDate` would settle against what the journal held on it. */
  checkable: boolean;
  /** The day `balances` were read for. */
  booksDate: string;
  /** The day the page's address names; none on a first visit. */
  pickedDate?: string;
  accounts: string[];
  feeAccount: string;
  unexplainedAccount: string;
};

type Place = { account: string; commodity: string };

const keyOf = (place: Place) => `${place.account}|${place.commodity}`;

/** What the panel under the table shows: ledger's last answer, or a result. */
type Outcome =
  | { kind: 'preview'; preview: MonthlyCheckPreview }
  | { kind: 'error'; message: string }
  | { kind: 'saved'; date: string };

const formatLedgerAmount = (amount: LedgerAmount) =>
  `${amount.commodity} ${amount.quantity}`;

const MonthlyCheckView = ({
  balances,
  checkable,
  booksDate,
  pickedDate,
  accounts,
  feeAccount: rememberedFeeAccount,
  unexplainedAccount: rememberedUnexplainedAccount,
}: Props) => {
  const [date, setDate] = useState(pickedDate ?? booksDate);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [targets, setTargets] = useState<Record<string, DifferenceTarget>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [added, setAdded] = useState<Place[]>([]);
  const [newPlace, setNewPlace] = useState<Place>({
    account: '',
    commodity: '',
  });
  const [feeAccount, setFeeAccount] = useState(rememberedFeeAccount);
  const [unexplainedAccount, setUnexplainedAccount] = useState(
    rememberedUnexplainedAccount
  );
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const previewId = useRef(0);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // The day last asked of the router, until its page arrives.
  const askedDate = useRef<string | null>(null);
  // The last day the owner stopped typing at.
  const [settledDate, setSettledDate] = useState<string | null>(null);

  // Next.js keeps this state when the menu's link or the Back button changes
  // the address, so the field follows it. Not to a day asked for here: the
  // owner may be typing the next one already. With no day in the address the
  // check is for the owner's own today, which only the browser knows.
  useEffect(() => {
    const asked = askedDate.current;
    askedDate.current = null;
    if (pickedDate && pickedDate === asked) return;
    previewId.current++;

    setOutcome(null);
    setDate(pickedDate ?? toISODate(new Date()));
  }, [pickedDate]);

  const readable = dateSchema.safeParse(date).success;

  // Not only on a pick: on a first visit the server's today can be another day
  // than the owner's, who may be in another time zone. Waits for a pause: a date
  // field changes on every digit typed, and each load runs ledger. Runs again
  // when a load ends: a click on the menu's link drops it before its day arrives.
  useEffect(() => {
    if (date === booksDate) return;
    if (pending && date === askedDate.current) return;
    const timer = setTimeout(() => {
      setSettledDate(date);
      if (!readable) return;
      askedDate.current = date;
      startTransition(() => router.replace(`?date=${date}`, { scroll: false }));
    }, 300);
    return () => clearTimeout(timer);
  }, [date, booksDate, readable, pending, router]);

  const loaded = date === booksDate;
  // Until the day's page arrives, nobody knows whether it can be checked.
  const busy = pending || !loaded;
  const preview = outcome?.kind === 'preview' ? outcome.preview : null;
  // Offered when adding a place: ledger commodities are case-sensitive, so a
  // typed `usdt` next to the books' `USDT` would start a second commodity.
  const commodities = [
    ...new Set(balances.map((balance) => balance.commodity)),
  ];
  const booksByKey = new Map(
    balances.map((balance) => [keyOf(balance), balance])
  );
  const places: Place[] = [
    ...balances,
    ...added.filter((place) => !booksByKey.has(keyOf(place))),
  ].filter((place) => !hidden.includes(keyOf(place)));
  const refusalId = useId();
  const usesDecimalComma = useDecimalMark() === ',';
  const refusal = places
    .map((place) =>
      decimalsRefusal(amounts[keyOf(place)] ?? '', usesDecimalComma)
    )
    .find(Boolean);
  const differenceByKey = new Map(
    [...(preview?.differences ?? []), ...(preview?.unbookable ?? [])].map(
      (difference) => [keyOf(difference), difference]
    )
  );

  const beforeByKey = new Map(
    (preview?.before ?? []).map((balance) => [keyOf(balance), balance])
  );

  // Any edit makes ledger's last answer stale, and one still on its way.
  const edited = () => {
    previewId.current++;
    setOutcome(null);
  };

  const input = () => ({
    date,
    feeAccount,
    unexplainedAccount,
    places: places.map((place): CheckedPlace => ({
      ...place,
      amount: amounts[keyOf(place)] ?? '',
      target: targets[keyOf(place)] ?? DEFAULT_TARGET,
    })),
  });

  const runPreview = () =>
    startTransition(async () => {
      const id = ++previewId.current;
      const result = await previewMonthlyCheckAction(input());
      if (id !== previewId.current) return;
      setOutcome(
        result.ok
          ? { kind: 'preview', preview: result }
          : { kind: 'error', message: result.message }
      );
    });

  const save = () =>
    startTransition(async () => {
      const result = await saveMonthlyCheckAction(input());
      if (!result.ok) {
        setOutcome({ kind: 'error', message: result.message });
        return;
      }
      setAmounts({});
      setTargets({});
      setAdded([]);
      setOutcome({ kind: 'saved', date });
    });

  const addPlace = () => {
    const place = {
      account: newPlace.account.trim(),
      commodity: newPlace.commodity.trim(),
    };
    if (!place.account || !place.commodity) return;
    setAdded((current) =>
      current.some((existing) => keyOf(existing) === keyOf(place))
        ? current
        : [...current, place]
    );
    setHidden((current) => current.filter((key) => key !== keyOf(place)));
    setNewPlace({ account: '', commodity: '' });
    edited();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="w-44">
        <Field
          label="Date"
          htmlFor="monthly-check-date"
          error={
            readable || date !== settledDate
              ? undefined
              : 'Enter a date from the year 1400 on to see what you held then.'
          }
        >
          <Input
            id="monthly-check-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              edited();
            }}
            required
          />
        </Field>
      </div>

      <TableScroll>
        {/* globals.css pads every cell 1rem outside any layer; a phone needs
            half that for the four columns to fit 390px without scrolling. */}
        <table className="w-full text-sm max-sm:[&_td]:px-2! max-sm:[&_th]:px-2!">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th>Place</th>
              <th className="hidden sm:table-cell">Commodity</th>
              <th className="text-right">Books</th>
              <th>App shows</th>
              <th className="hidden text-right sm:table-cell">Difference</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {places.map((place) => {
              const key = keyOf(place);
              const books = booksByKey.get(key);
              const difference = differenceByKey.get(key);
              const amount = amounts[key] ?? '';
              const before = beforeByKey.get(key);
              // ledger answers in its own spelling, so a row typed under a
              // commodity's alias has none of the three: showing 0 for it
              // would hide a real balance.
              const checked =
                preview !== null &&
                amount.trim() !== '' &&
                Boolean(before || books || difference);
              const differenceText =
                difference?.quantity ?? (checked ? '0' : '');
              return (
                <tr key={key} className="border-t align-top">
                  <td>
                    {/* Wrap only at the colons: a phone keeps the input in view. */}
                    {place.account
                      .split(':')
                      .flatMap((segment, index) =>
                        index === 0
                          ? [segment]
                          : [':', <wbr key={index} />, segment]
                      )}
                  </td>
                  <td className="hidden sm:table-cell">{place.commodity}</td>
                  <td className="text-right tabular-nums">
                    {loaded ? (books?.quantity ?? '0') : readable ? '…' : '–'}
                    {/* A phone folds the commodity column in here. */}
                    <span className="sm:hidden"> {place.commodity}</span>
                    {checked && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Balance on {preview.date}:{' '}
                        {formatLedgerAmount({
                          ...place,
                          quantity: before?.quantity ?? '0',
                        })}
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="w-24 sm:w-36">
                      <AmountInput
                        aria-label={`What the app shows for ${place.account} in ${place.commodity}`}
                        refusalId={refusalId}
                        value={amount}
                        onChange={(raw) => {
                          setAmounts((current) => ({
                            ...current,
                            [key]: raw,
                          }));
                          edited();
                        }}
                      />
                    </div>
                    <DecimalsHint
                      amount={amount}
                      currency={place.commodity}
                      className="block"
                    />
                    <select
                      aria-label={`Where the difference for ${place.account} in ${place.commodity} goes`}
                      value={targets[key] ?? DEFAULT_TARGET}
                      onChange={(event) => {
                        const target = event.target.value as DifferenceTarget;
                        setTargets((current) => ({
                          ...current,
                          [key]: target,
                        }));
                        edited();
                      }}
                      className="border-input bg-background mt-1 block w-auto min-w-24 rounded-md border px-1 py-1 text-xs sm:w-36"
                    >
                      <option value="fee">Fee</option>
                      <option value="unexplained">Unexplained</option>
                    </select>
                    {/* A phone folds the difference column in here. */}
                    {differenceText && (
                      <span className="mt-1 block text-xs text-muted-foreground tabular-nums sm:hidden">
                        Difference {differenceText}
                      </span>
                    )}
                  </td>
                  <td className="hidden text-right tabular-nums sm:table-cell">
                    {differenceText}
                  </td>
                  <td className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Hide ${place.account} in ${place.commodity}`}
                      onClick={() => {
                        setHidden((current) => [...current, key]);
                        edited();
                      }}
                    >
                      Hide
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>

      {refusal && (
        <p id={refusalId} role="status" className="text-destructive text-xs">
          {refusal}
        </p>
      )}

      {hidden.length > 0 && (
        <Button
          variant="link"
          size="sm"
          className="self-start"
          onClick={() => {
            setHidden([]);
            edited();
          }}
        >
          Show {hidden.length} hidden place{hidden.length === 1 ? '' : 's'}
        </Button>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-64">
          <AccountField
            label="Add a place"
            role="asset"
            accounts={accounts}
            value={newPlace.account}
            onChange={(account) =>
              setNewPlace((current) => ({ ...current, account }))
            }
          />
        </div>
        <div className="w-36">
          <Field label="Commodity" htmlFor="place-commodity">
            <Combobox
              id="place-commodity"
              value={newPlace.commodity}
              options={commodities}
              placeholder="Commodity"
              onChange={(commodity) =>
                setNewPlace((current) => ({ ...current, commodity }))
              }
            />
          </Field>
        </div>
        <Button variant="outline" onClick={addPlace}>
          Add row
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="min-w-64">
          <AccountField
            label="Book fees to"
            role="expense"
            accounts={accounts}
            value={feeAccount}
            onChange={(account) => {
              setFeeAccount(account);
              edited();
            }}
          />
        </div>
        <div className="min-w-64">
          <AccountField
            label="Book unexplained differences to"
            role="expense"
            accounts={accounts}
            value={unexplainedAccount}
            onChange={(account) => {
              setUnexplainedAccount(account);
              edited();
            }}
          />
        </div>
      </div>

      {preview && (
        <div className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
          {preview.differences.length + preview.unbookable.length === 0 && (
            <p>
              Nothing is missing: every place you typed matches its balance on{' '}
              {preview.date}.
            </p>
          )}
          {preview.differences.length > 0 && preview.booked.length === 0 && (
            <p>
              The differences cancel out, so nothing goes to an expense account.
            </p>
          )}
          {[...new Set(preview.booked.map((amount) => amount.account))].map(
            (account) => (
              <p key={account}>
                Goes to {account}:{' '}
                <span className="font-medium tabular-nums">
                  {preview.booked
                    .filter((amount) => amount.account === account)
                    .map(formatLedgerAmount)
                    .join(' + ')}
                </span>
              </p>
            )
          )}
          {preview.unbookable.map((gap) => (
            <p
              key={keyOf(gap)}
              role="alert"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2"
            >
              {gap.account} is off by {formatLedgerAmount(gap)}. {gap.commodity}{' '}
              shows too few decimals for the check to book that, so a save
              leaves it out. Raise the decimals of {gap.commodity} on the
              Currencies page first to book it.
            </p>
          ))}
          {preview.gains.map((gain) => (
            <p
              key={gain}
              role="alert"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2"
            >
              {gain}
            </p>
          ))}
        </div>
      )}
      {outcome?.kind === 'error' && (
        <p className="text-sm text-destructive">{outcome.message}</p>
      )}
      {outcome?.kind === 'saved' && (
        <p className="text-sm text-green-600">
          Saved. Each place you typed now holds that amount as of {outcome.date}
          , to the decimals its commodity shows.
        </p>
      )}

      {loaded && !checkable ? (
        <p
          role="alert"
          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
        >
          {booksDate} can&apos;t be checked. The check would go into your main
          journal file, where entries from later days come before its place, or
          earlier ones come after it, the files it includes counted in. It would
          book them as a difference that isn&apos;t there.
        </p>
      ) : (
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={runPreview}>
            Preview
          </Button>
          <Button disabled={busy} onClick={save}>
            {pending ? 'Working…' : 'Save'}
          </Button>
        </div>
      )}
    </div>
  );
};

export default MonthlyCheckView;
