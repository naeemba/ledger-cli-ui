'use client';

import { useState, useTransition } from 'react';
import { previewMonthlyCheckAction, saveMonthlyCheckAction } from './actions';
import type {
  CheckedPlace,
  LedgerAmount,
  MonthlyCheckPreview,
} from './monthlyCheck';
import Combobox from '@/components/Combobox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableScroll } from '@/components/ui/table';
import DecimalsHint from '@/features/transactions/DecimalsHint';
import {
  AccountField,
  Field,
} from '@/features/transactions/entry/typeForms/fields';
import { toISODate } from '@/utils/date';

type Props = {
  balances: LedgerAmount[];
  accounts: string[];
  feeAccount: string;
};

type Place = { account: string; commodity: string };

const keyOf = (place: Place) => `${place.account}|${place.commodity}`;

/** What the panel under the table shows: ledger's last answer, or a result. */
type Outcome =
  | { kind: 'preview'; preview: MonthlyCheckPreview }
  | { kind: 'error'; message: string }
  | { kind: 'saved' };

const formatLedgerAmount = (amount: LedgerAmount) =>
  `${amount.commodity} ${amount.quantity}`;

const MonthlyCheckView = ({
  balances,
  accounts,
  feeAccount: rememberedFeeAccount,
}: Props) => {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [added, setAdded] = useState<Place[]>([]);
  const [newPlace, setNewPlace] = useState<Place>({
    account: '',
    commodity: '',
  });
  const [feeAccount, setFeeAccount] = useState(rememberedFeeAccount);
  const [date, setDate] = useState(() => toISODate(new Date()));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pending, startTransition] = useTransition();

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
  const differenceByKey = new Map(
    (preview?.differences ?? []).map((difference) => [
      keyOf(difference),
      difference,
    ])
  );

  // Any edit makes ledger's last answer stale.
  const edited = () => setOutcome(null);

  const input = () => ({
    date,
    feeAccount,
    places: places.map((place): CheckedPlace => ({
      ...place,
      amount: amounts[keyOf(place)] ?? '',
    })),
  });

  const runPreview = () =>
    startTransition(async () => {
      const result = await previewMonthlyCheckAction(input());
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
      setAdded([]);
      setOutcome({ kind: 'saved' });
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
              const differenceText =
                difference?.quantity ??
                (preview && amount.trim() !== '' ? '0' : '');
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
                    {books ? books.quantity : '0'}
                    {/* A phone folds the commodity column in here. */}
                    <span className="sm:hidden"> {place.commodity}</span>
                  </td>
                  <td>
                    <Input
                      aria-label={`What the app shows for ${place.account} in ${place.commodity}`}
                      inputMode="decimal"
                      className="w-24 sm:w-36"
                      value={amount}
                      onChange={(event) => {
                        setAmounts((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }));
                        edited();
                      }}
                    />
                    <DecimalsHint
                      amount={amount}
                      currency={place.commodity}
                      className="block"
                    />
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
          <Field label="Commodity">
            <Combobox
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

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1">
          <Label htmlFor="monthly-check-date">Date</Label>
          <Input
            id="monthly-check-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              edited();
            }}
          />
        </div>
        <div className="min-w-64 flex-1">
          <AccountField
            label="Book the difference to"
            role="expense"
            accounts={accounts}
            value={feeAccount}
            onChange={(account) => {
              setFeeAccount(account);
              edited();
            }}
          />
        </div>
      </div>

      {preview && (
        <div className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
          {preview.fees.length === 0 ? (
            <p>Nothing is missing: every place you typed matches the books.</p>
          ) : (
            <p>
              Goes to {feeAccount}:{' '}
              <span className="font-medium tabular-nums">
                {preview.fees.map(formatLedgerAmount).join(' + ')}
              </span>
            </p>
          )}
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
          Saved. The books now match what you typed.
        </p>
      )}

      <div className="flex gap-2">
        <Button variant="outline" disabled={pending} onClick={runPreview}>
          Preview
        </Button>
        <Button disabled={pending} onClick={save}>
          {pending ? 'Working…' : 'Save'}
        </Button>
      </div>
    </div>
  );
};

export default MonthlyCheckView;
