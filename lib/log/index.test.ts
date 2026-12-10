import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { LOG_HOOKS, REDACT_PATHS } from './index';

// Build a logger that writes to an in-memory sink so we can assert on output.
const capture = () => {
  const lines: string[] = [];
  const logger = pino(
    { redact: { paths: REDACT_PATHS, censor: '[redacted]' }, base: null },
    { write: (s: string) => lines.push(s) }
  );
  return { logger, lines };
};

describe('logger redaction', () => {
  it('censors sensitive top-level keys', () => {
    const { logger, lines } = capture();
    logger.info({ passphrase: 'hunter2', userId: 'alice' }, 'unlock');
    const out = JSON.parse(lines[0]);
    expect(out.passphrase).toBe('[redacted]');
    expect(out.userId).toBe('alice');
  });

  it('censors nested secret/token keys', () => {
    const { logger, lines } = capture();
    logger.info({ ctx: { token: 't', secret: 's' } }, 'x');
    const out = JSON.parse(lines[0]);
    expect(out.ctx.token).toBe('[redacted]');
    expect(out.ctx.secret).toBe('[redacted]');
  });
});

describe('a locked journal', () => {
  const locked = () =>
    Object.assign(new Error('Journal is locked'), { name: 'LockedError' });

  it('logs a LockedError reported as an error at info', () => {
    const lines: string[] = [];
    const logger = pino(
      { hooks: LOG_HOOKS, base: null },
      { write: (s: string) => lines.push(s) }
    );
    logger.error({ err: locked() }, 'failed to load notebook');
    logger.error({ errorName: 'LockedError' }, 'failed to load shares');
    logger.error({ err: new Error('ledger died') }, 'failed to load fees');
    expect(lines.map((line) => JSON.parse(line).level)).toEqual([30, 30, 50]);
    expect(JSON.parse(lines[0]).msg).toBe('failed to load notebook');
  });
});
