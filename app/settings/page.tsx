import { Settings } from '@/features/settings';
import { auditService } from '@/lib/audit';
import { requireUser } from '@/lib/auth/require-user';
import { cryptoStatus } from '@/lib/crypto/gate';
import { parseDashboardWidgets } from '@/lib/dashboard/widgets';
import {
  getAvailableCurrencies,
  getCommodityAliasMap,
  savedDefaultCurrency,
  userSettingRepository,
  withDefaultCurrency,
} from '@/lib/settings';
import { parseEntryTabOrder } from '@/lib/transactions/entryTabs';

const SettingsPage = async () => {
  const user = await requireUser();
  const [{ currencies, base }, aliasMap, row, status, recentActivity] =
    await Promise.all([
      getAvailableCurrencies(),
      getCommodityAliasMap(),
      userSettingRepository.get(user.id),
      cryptoStatus(user.id),
      auditService.listForUser(user.id, { limit: 3 }),
    ]);
  const { savedDefault, envFallback, effective } = savedDefaultCurrency(
    row?.baseCurrency,
    aliasMap
  );
  return (
    <Settings
      base={base}
      currencies={withDefaultCurrency(currencies, effective)}
      savedDefault={savedDefault}
      envFallback={envFallback}
      encryptionEnabled={status !== 'unset'}
      recentActivity={recentActivity}
      entryTabOrder={parseEntryTabOrder(row?.entryTabOrder ?? null)}
      dashboardWidgets={parseDashboardWidgets(row?.dashboardWidgets ?? null)}
    />
  );
};

export default SettingsPage;
