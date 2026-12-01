'use client';

import { useState, useTransition } from 'react';
import { previewMonthlyCheckAction, saveMonthlyCheckAction } from './actions';
import type {
  CheckedPlace,
  LedgerAmount,
  MonthlyCheckPreview,
} from './monthlyCheck';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TableScroll } from '@/components/ui/table';
import DecimalsHint from '@/features/transactions/DecimalsHint';
import { toISODate } from '@/utils/date';

type Props = {
  balances: LedgerAmount[];
  assetAccounts: string[];
  expenseAccounts: string[];
  feeAccount: string;
};

type Place = { account: string; commodity: string };

const keyOf = (place: Place) => `${place.account}|${place.commodity}`;

const show = (amount: LedgerAmount) => `${amount.commodity} ${amount.quantity}`;

const MonthlyCheckView = ({
  balances,
  assetAccounts,
  expenseAccounts,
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
  const [preview, setPreview] = useState<MonthlyCheckPreview | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const booksByKey = new Map(balances.map((b) => [keyOf(b), b]));
  const places: Place[] = [
    ...balances,
    ...added.filter((place) => !booksByKey.has(keyOf(place))),
  ].filter((place) => !hidden.includes(keyOf(place)));
  const differenceByKey = new Map(
    (preview?.differences ?? []).map((d) => [keyOf(d), d])
  );

  // Any edit makes ledger's last answer stale.
  const edited = () => {
    setPreview(null);
    setMessage(null);
    setSaved(false);
  };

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
      setMessage(result.ok ? null : result.message);
      setPreview(result.ok ? result : null);
    });

  const save = () =>
    startTransition(async () => {
      const result = await saveMonthlyCheckAction(input());
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setAmounts({});
      setAdded([]);
      setPreview(null);
      setMessage(null);
      setSaved(true);
    });

  const addPlace = () => {
    const place = {
      account: newPlace.account.trim(),
      commodity: newPlace.commodity.trim(),
    };
    if (!place.account || !place.commodity) return;
    setAdded((current) => [...current, place]);
    setHidden((current) => current.filter((key) => key !== keyOf(place)));
    setNewPlace({ account: '', commodity: '' });
    edited();
  };

  return (
    <div className="flex flex-col gap-6">
      <TableScroll>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1">Place</th>
              <th>Commodity</th>
              <th className="text-right">Books</th>
              <th className="pl-4">App shows</th>
              <th className="text-right">Difference</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {places.map((place) => {
              const key = keyOf(place);
              const books = booksByKey.get(key);
              const difference = differenceByKey.get(key);
              const amount = amounts[key] ?? '';
              return (
                <tr key={key} className="border-t align-top">
                  <td className="py-2 break-all">{place.account}</td>
                  <td className="py-2">{place.commodity}</td>
                  <td className="py-2 text-right tabular-nums">
                    {books ? books.quantity : '0'}
                  </td>
                  <td className="py-1 pl-4">
                    <Input
                      aria-label={`What the app shows for ${place.account} in ${place.commodity}`}
                      inputMode="decimal"
                      className="w-36"
                      value={amount}
                      onChange={(e) => {
                        setAmounts((current) => ({
                          ...current,
                          [key]: e.target.value,
                        }));
                        edited();
                      }}
                    />
                    <DecimalsHint
                      amount={amount}
                      currency={place.commodity}
                      className="block"
                    />
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {difference
                      ? difference.quantity
                      : preview && amount.trim() !== ''
                        ? '0'
                        : ''}
                  </td>
                  <td className="py-1 text-right">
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
          onClick={() => setHidden([])}
        >
          Show {hidden.length} hidden place{hidden.length === 1 ? '' : 's'}
        </Button>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="monthly-check-new-account">Add a place</Label>
          <Input
            id="monthly-check-new-account"
            list="monthly-check-asset-accounts"
            placeholder="Assets:Crypto:LBank"
            value={newPlace.account}
            onChange={(e) =>
              setNewPlace((current) => ({
                ...current,
                account: e.target.value,
              }))
            }
          />
          <datalist id="monthly-check-asset-accounts">
            {assetAccounts.map((account) => (
              <option key={account} value={account} />
            ))}
          </datalist>
        </div>
        <div className="w-28 space-y-1">
          <Label htmlFor="monthly-check-new-commodity">Commodity</Label>
          <Input
            id="monthly-check-new-commodity"
            placeholder="USDT"
            value={newPlace.commodity}
            onChange={(e) =>
              setNewPlace((current) => ({
                ...current,
                commodity: e.target.value,
              }))
            }
          />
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
            onChange={(e) => {
              setDate(e.target.value);
              edited();
            }}
          />
        </div>
        <div className="min-w-64 flex-1 space-y-1">
          <Label htmlFor="monthly-check-fee-account">
            Book the difference to
          </Label>
          <Input
            id="monthly-check-fee-account"
            list="monthly-check-expense-accounts"
            value={feeAccount}
            onChange={(e) => {
              setFeeAccount(e.target.value);
              edited();
            }}
          />
          <datalist id="monthly-check-expense-accounts">
            {expenseAccounts.map((account) => (
              <option key={account} value={account} />
            ))}
          </datalist>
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
                {preview.fees.map(show).join(' + ')}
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
      {message && <p className="text-sm text-destructive">{message}</p>}
      {saved && (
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
