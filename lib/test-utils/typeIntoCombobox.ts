import { act } from 'react';

/**
 * For a test under happy-dom: types `text` into `input`. The value goes
 * through the native setter so React sees the input event.
 */
export const typeIntoInput = async (input: HTMLInputElement, text: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

/** For a test under happy-dom: opens the picker behind `trigger`. */
export const openCombobox = (trigger: HTMLElement) =>
  act(async () => trigger.click());

/**
 * For a test under happy-dom: opens the cmdk picker behind `trigger`, types
 * `text` into its search box, and returns the rows it then offers.
 */
export const typeIntoCombobox = async (
  trigger: HTMLElement,
  text: string
): Promise<HTMLElement[]> => {
  await openCombobox(trigger);
  await typeIntoInput(
    document.querySelector<HTMLInputElement>('[cmdk-input]')!,
    text
  );
  return [...document.querySelectorAll<HTMLElement>('[cmdk-item]')];
};

/**
 * For a test under happy-dom: types `text` into the picker behind `trigger`
 * and chooses the first row it then offers.
 */
export const pickFromCombobox = async (trigger: HTMLElement, text: string) => {
  const [option] = await typeIntoCombobox(trigger, text);
  await act(async () => option.click());
};
