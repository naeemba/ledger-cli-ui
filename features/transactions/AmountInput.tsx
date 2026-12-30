'use client';

import * as React from 'react';
import {
  caretAfterFormat,
  cleanAmountInput,
  countSignificant,
  decimalsRefusal,
  groupAmountInput,
  isUnreadableAmount,
  keepsTypedText,
} from './AmountInput.util';
import { useDecimalMark } from '@/components/DecimalMark';
import { Input } from '@/components/ui/input';

type AmountInputProps = Omit<
  React.ComponentProps<typeof Input>,
  'value' | 'onChange' | 'type'
> & {
  value: string;
  onChange: (raw: string) => void;
  /**
   * The id of the text saying why the amount is refused, for a form that shows
   * it itself. Without it the field shows the reason: on a line of its own in
   * a wrapping flex row or a grid, below the field anywhere else.
   */
  refusalId?: string;
};

// A controlled amount field that displays comma-grouped digits while emitting
// the raw, un-grouped string to its parent, or the text as typed when cleaning
// would change the number (see `keepsTypedText`), so the server rejects it by
// row. The parent must therefore tolerate a `value` that is not a number.
// Restores the caret after each reformat so inserting a
// digit that shifts a comma doesn't jump the cursor to the end.
//
// In a journal that writes decimals with a comma nothing is grouped or cleaned:
// `1,234` is 1.234 there and cleaning would book 1234. The text goes out as
// typed, and both a comma and a point are refused on save.
const AmountInput = ({
  value,
  onChange,
  refusalId,
  'aria-describedby': describedBy,
  ...props
}: AmountInputProps) => {
  const usesDecimalComma = useDecimalMark() === ',';
  const refusal = decimalsRefusal(value, usesDecimalComma);
  const ownRefusalId = React.useId();
  const ref = React.useRef<HTMLInputElement>(null);
  const caretRef = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    if (caretRef.current !== null && ref.current) {
      ref.current.setSelectionRange(caretRef.current, caretRef.current);
      caretRef.current = null;
    }
  });

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const typed = event.target.value;
    if (usesDecimalComma) {
      onChange(typed);
      return;
    }
    const nativeEvent = event.nativeEvent as InputEvent;
    const pasted = nativeEvent.inputType?.startsWith('insertFrom') ?? false;
    if (keepsTypedText(value, typed, nativeEvent.data ?? null, pasted)) {
      onChange(typed);
      return;
    }
    const selectionStart = event.target.selectionStart ?? typed.length;
    const significantBefore = countSignificant(typed, selectionStart);
    const raw = cleanAmountInput(typed);
    caretRef.current = caretAfterFormat(
      groupAmountInput(raw),
      significantBefore
    );
    onChange(raw);
  };

  return (
    <>
      <Input
        ref={ref}
        type="text"
        inputMode="decimal"
        value={
          usesDecimalComma || isUnreadableAmount(value)
            ? value
            : groupAmountInput(value)
        }
        aria-invalid={refusal ? true : undefined}
        aria-describedby={
          [describedBy, refusal && (refusalId ?? ownRefusalId)]
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={handleChange}
        {...props}
      />
      {refusal && !refusalId && (
        <span
          id={ownRefusalId}
          role="status"
          className="order-last col-span-full block basis-full text-xs text-destructive"
        >
          {refusal}
        </span>
      )}
    </>
  );
};

export default AmountInput;
