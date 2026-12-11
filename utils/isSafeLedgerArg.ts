/** Reject argv flag-smuggling: a non-empty value that does not begin with '-'. */
export const isSafeLedgerArg = (value: string): boolean => {
  const v = value.trim();
  return v !== '' && !v.startsWith('-');
};
