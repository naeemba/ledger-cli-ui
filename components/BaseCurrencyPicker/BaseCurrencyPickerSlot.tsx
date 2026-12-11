import 'server-only';
import BaseCurrencyPicker from './BaseCurrencyPicker';
import { getOptionalUser } from '@/lib/auth/require-user';
import {
  getAvailableCurrencies,
  getCommodityAliasMap,
  savedDefaultCurrency,
  userSettingRepository,
  withDefaultCurrency,
} from '@/lib/settings';

const BaseCurrencyPickerSlot = async () => {
  const user = await getOptionalUser();
  if (!user) return null;
  const [{ currencies, base }, aliasMap, row] = await Promise.all([
    getAvailableCurrencies(),
    getCommodityAliasMap(),
    userSettingRepository.get(user.id),
  ]);
  const { savedDefault, effective } = savedDefaultCurrency(
    row?.baseCurrency,
    aliasMap
  );
  return (
    <BaseCurrencyPicker
      current={base}
      available={withDefaultCurrency(currencies, effective)}
      savedDefault={savedDefault}
    />
  );
};

export default BaseCurrencyPickerSlot;
