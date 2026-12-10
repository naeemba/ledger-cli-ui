import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { readCommodityDeclarations } from './journalDeclarations';
import type {
  JournalLayout,
  JournalRepository,
} from '@/lib/journal/repository';
import { SEVERAL_COMMODITIES_JOURNAL } from '@/lib/test-utils/severalCommoditiesJournal';

describe('readCommodityDeclarations', () => {
  it('reads the aliases and the default commodity from an included file', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'declarations-'));
    try {
      const mainPath = path.join(dir, 'main.ledger');
      await fs.writeFile(
        path.join(dir, 'kirt.ledger'),
        'commodity KIRT\n    alias Kirt\n    default\n'
      );
      await fs.writeFile(
        mainPath,
        `include kirt.ledger\n${SEVERAL_COMMODITIES_JOURNAL.replace(
          'commodity KIRT\n    alias Kirt\n    default\n',
          ''
        )}`
      );
      const repository = {
        readFile: (file: string) => fs.readFile(file, 'utf-8'),
      } as unknown as JournalRepository;
      const layout = {
        dir,
        mainPath,
        userPriceDbPath: null,
      } as unknown as JournalLayout;

      const { aliasMap, journalDefault } = await readCommodityDeclarations(
        repository,
        layout
      );

      expect(journalDefault).toBe('KIRT');
      expect(aliasMap.get('Kirt')).toBe('KIRT');
      expect(aliasMap.get('AUD')).toBe('AU$');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
