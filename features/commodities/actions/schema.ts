import { z } from 'zod';
import { MAX_DECIMAL_PLACES } from '@/lib/commodities/blocks';

export const symbolSchema = z
  .string()
  .trim()
  .min(1, 'Symbol is required')
  .max(10, 'Symbol is too long')
  .refine(
    (value) => /^[^\s\x00-\x1f;"]+$/.test(value),
    'Symbol contains forbidden characters'
  );

export const decimalPlacesSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_DECIMAL_PLACES);

export const commodityDefinitionSchema = z
  .object({
    symbol: symbolSchema,
    note: z.string().trim().max(200, 'Note is too long').default(''),
    aliases: z.array(symbolSchema).max(10).default([]),
    decimalPlaces: decimalPlacesSchema.nullable(),
    nomarket: z.boolean().default(false),
    isDefault: z.boolean().default(false),
  })
  .refine(
    (value) =>
      new Set([value.symbol, ...value.aliases]).size ===
      value.aliases.length + 1,
    { message: 'Aliases must be distinct from each other and the symbol' }
  );

export type CommodityDefinitionInput = z.infer<
  typeof commodityDefinitionSchema
>;

export const updateCommoditySchema = z.union([
  z.object({ symbol: symbolSchema, definition: commodityDefinitionSchema }),
  z.object({
    symbol: symbolSchema,
    raw: z
      .string()
      .max(2000)
      .refine(
        (value) => !/^\s*include\b/m.test(value),
        'include directives are not allowed here'
      ),
  }),
]);

export type UpdateCommodityInput = z.infer<typeof updateCommoditySchema>;

export const raiseDecimalsSchema = z.object({
  file: z.string().min(1).max(255),
  // Only selects a block some file already declares, never written, so any
  // symbol ledger accepts there goes; raiseDecimals refuses an unknown one.
  symbol: z.string().trim().min(1).max(255),
  decimalPlaces: decimalPlacesSchema,
});

export const setNomarketSchema = z.object({
  file: z.string().min(1).max(255),
  // As in raiseDecimalsSchema: only selects a block, never written.
  symbol: z.string().trim().min(1).max(255),
  nomarket: z.boolean(),
});
