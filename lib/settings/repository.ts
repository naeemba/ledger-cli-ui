import { eq, sql } from 'drizzle-orm';
import { userSetting, type UserSetting } from '@/db/schema/userSetting';
import type { DbInstance } from '@/lib/db/connection';

/** The accounts the monthly check books differences to, remembered per user. */
export type MonthlyCheckAccounts = {
  feeAccount: string;
  unexplainedAccount: string;
};

export class UserSettingRepository {
  constructor(private readonly db: DbInstance) {}

  async get(userId: string): Promise<UserSetting | null> {
    const rows = await this.db
      .select()
      .from(userSetting)
      .where(eq(userSetting.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  }

  async upsertBaseCurrency(userId: string, value: string): Promise<void> {
    await this.db
      .insert(userSetting)
      .values({ userId, baseCurrency: value })
      .onConflictDoUpdate({
        target: userSetting.userId,
        // sql`now()` (DB clock) to match the createdAt/updatedAt convention.
        set: { baseCurrency: value, updatedAt: sql`now()` },
      });
  }

  async upsertEntryTabOrder(userId: string, value: string): Promise<void> {
    await this.db
      .insert(userSetting)
      .values({ userId, entryTabOrder: value })
      .onConflictDoUpdate({
        target: userSetting.userId,
        set: { entryTabOrder: value, updatedAt: sql`now()` },
      });
  }

  async upsertDashboardWidgets(userId: string, value: string): Promise<void> {
    await this.db
      .insert(userSetting)
      .values({ userId, dashboardWidgets: value })
      .onConflictDoUpdate({
        target: userSetting.userId,
        set: { dashboardWidgets: value, updatedAt: sql`now()` },
      });
  }

  async upsertMonthlyCheckAccounts(
    userId: string,
    accounts: MonthlyCheckAccounts
  ): Promise<void> {
    const value = {
      monthlyCheckFeeAccount: accounts.feeAccount,
      monthlyCheckUnexplainedAccount: accounts.unexplainedAccount,
    };
    await this.db
      .insert(userSetting)
      .values({ userId, ...value })
      .onConflictDoUpdate({
        target: userSetting.userId,
        set: { ...value, updatedAt: sql`now()` },
      });
  }
}
