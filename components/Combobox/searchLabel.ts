/**
 * Names a picker's search box after the picker: "Search Received into". Reads
 * the name off the trigger, so a picker named by a `<label htmlFor>` needs no
 * second copy of it. An `aria-label` wins over the label, as it does for the
 * trigger's own name.
 */
export const searchLabel = (trigger: HTMLButtonElement | null): string => {
  const name =
    trigger?.getAttribute('aria-label') ?? trigger?.labels[0]?.textContent;
  return name ? `Search ${name.trim()}` : 'Search';
};
