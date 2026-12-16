import { act } from 'react';

/**
 * For a test under happy-dom: opens the cmdk picker behind `trigger`, types
 * `text` into its search box, and returns the rows it then offers. The value
 * goes through the native setter so React sees the input event.
 */
export const typeIntoCombobox = async (
  trigger: HTMLElement,
  text: string
): Promise<HTMLElement[]> => {
  await act(async () => trigger.click());
  const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return [...document.querySelectorAll<HTMLElement>('[cmdk-item]')];
};
