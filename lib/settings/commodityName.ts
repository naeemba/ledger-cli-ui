/** `name` as ledger prints it: an alias (`AUD`) becomes its commodity (`AU$`). */
export const commodityName = (
  name: string,
  aliasMap: ReadonlyMap<string, string>
): string => aliasMap.get(name) ?? name;
