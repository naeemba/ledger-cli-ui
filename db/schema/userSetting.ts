import { sql } from 'drizzle-orm';
import { user } from '@naeemba/next-starter/schema';
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const userSetting = pgTable('userSetting', {
  userId: text('userId')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  // Nullable: a row may exist holding only journalMain before the user picks a
  // base currency. Consumers fall back to env.DEFAULT_CURRENCY when null.
  baseCurrency: text('baseCurrency'),
  // Relative path (within the user's journal dir) of the main ledger file.
  // Folded in from the old user table, which the auth package now owns.
  journalMain: text('journalMain').notNull().default('main.ledger'),
  // Comma-joined order of the transaction-entry tabs (e.g. "types,form,raw").
  // Nullable: consumers fall back to DEFAULT_TAB_ORDER when null. The first id
  // is the default tab the entry shell opens on.
  entryTabOrder: text('entryTabOrder'),
  // Comma-joined dashboard widget order; a "-" prefix marks a hidden widget
  // (e.g. "stats,-savedViews,trends"). Nullable: consumers fall back to
  // DEFAULT_WIDGETS when null.
  dashboardWidgets: text('dashboardWidgets'),
  // Expenses account the monthly check books its differences to. Nullable:
  // consumers fall back to DEFAULT_FEE_ACCOUNT when null.
  monthlyCheckFeeAccount: text('monthlyCheckFeeAccount'),
  // Expenses account for the differences the owner marks unexplained (a
  // forgotten coffee, a missing entry) rather than a fee. Nullable: consumers
  // fall back to DEFAULT_UNEXPLAINED_ACCOUNT when null.
  monthlyCheckUnexplainedAccount: text('monthlyCheckUnexplainedAccount'),
  updatedAt: timestamp('updatedAt')
    .notNull()
    .default(sql`now()`),
});

export type UserSetting = typeof userSetting.$inferSelect;
