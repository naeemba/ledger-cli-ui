// The JS spelling of each POSIX class boost accepts inside a `[...]`. JS has
// none, and reads `[[:digit:]]` as a class of `[ : d i g t` then a `]`. The
// regex is case-insensitive, so `upper` and `lower` both cover every letter.
const POSIX_CLASSES: Record<string, string> = {
  alnum: 'A-Za-z0-9',
  alpha: 'A-Za-z',
  blank: ' \\t',
  digit: '0-9',
  lower: 'A-Za-z',
  punct: '!-\\/:-@\\[-`{-~',
  space: '\\s',
  upper: 'A-Za-z',
  word: '\\w',
  xdigit: '0-9A-Fa-f',
};

// NAME_MAX: no file name is longer, so no include target ledger can match one
// with needs to be. Above it the matcher gives up, which bounds the work an
// uploaded line can cost: the target comes from journal text, which nothing
// else limits short of the upload cap.
const MAXIMUM_PATTERN_LENGTH = 255;

type NameAtom = { pattern: RegExp; skippable: boolean; repeats: boolean };

// A `[...]` the JS translation reads differently from ledger, which copies a
// class only up to its first `]`. A leading `]` (or `^]`) is a literal there
// and an empty class here; a `*`, `?` or `\` after a POSIX class's `]` is
// translated by ledger and kept literal here.
const UNREADABLE_CLASS = /^\[\^?\]|\[:[a-z]+:\][\s\S]*[*?\\]/;

// A zero-width or back-reference escape: it can't match the one character an
// atom is tested against.
const UNREADABLE_ESCAPE = /^\\[bB1-9]$/;

/**
 * The regex ledger 3.4.1 makes of an include target's last part
 * (mask_t::assign_glob): `*` is `.*`, `?` is `.`, `\x` is `x`, a `[...]` and
 * every other character pass through as regex, matched against the whole
 * file name ignoring case.
 *
 * The target is uploaded text, so it is never handed to the JS regex engine
 * whole: `include (a+)+$` beside a long file name would backtrack for minutes
 * on the server's only thread. It is split into single-character atoms with
 * `*`, `+` and `?` quantifiers and matched by stepping a set of positions:
 * work is at most pattern length times name length, and the pattern is capped
 * at {@link MAXIMUM_PATTERN_LENGTH}.
 *
 * Null when it can't be read that way: longer than the cap, a group, `|`,
 * `{n}`, an anchor, a class or escape listed above, or an atom JS can't
 * compile.
 */
export const ledgerNameMatcher = (
  pattern: string
): ((name: string) => boolean) | null => {
  if (pattern.length > MAXIMUM_PATTERN_LENGTH) return null;
  let readable = true;
  const source = pattern.replace(
    /\[(?:\[:[a-z]+:\]|[^\]])*\]?|\\(.)|[*?]/g,
    (token, escaped?: string) => {
      if (escaped !== undefined) return escaped;
      if (token === '*') return '.*';
      if (token === '?') return '.';
      if (UNREADABLE_CLASS.test(token)) readable = false;
      return token.replace(
        /\[:([a-z]+):\]/g,
        (posix, name: string) => POSIX_CLASSES[name] ?? posix
      );
    }
  );
  if (!readable) return null;
  const atoms: NameAtom[] = [];
  const parts = source.match(/\[(?:\\.|[^\]\\])*\]|\\.|[\s\S]/g) ?? [];
  for (const part of parts) {
    const last = atoms.at(-1);
    if (part === '*' || part === '?' || part === '+') {
      if (!last || last.skippable) return null;
      if (part === '+') atoms.push({ ...last, skippable: true, repeats: true });
      else {
        last.skippable = true;
        last.repeats = part === '*';
      }
      continue;
    }
    if (/^[()|{}^$[]$/.test(part) || UNREADABLE_ESCAPE.test(part)) return null;
    const fragment =
      part === '.' || part.length > 1
        ? part
        : part.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
    try {
      const atomPattern = new RegExp(`^${fragment}$`, 'is');
      atoms.push({ pattern: atomPattern, skippable: false, repeats: false });
    } catch {
      return null;
    }
  }
  // Grows `positions` in place: a skippable atom also lets the next one start
  // where it stands, and iterating a Set visits what is added during the loop,
  // so a run like `a*b*c*` chains through.
  const addSkippablePositions = (positions: Set<number>) => {
    for (const position of positions) {
      if (atoms[position]?.skippable) positions.add(position + 1);
    }
    return positions;
  };
  return (name) => {
    let positions = addSkippablePositions(new Set([0]));
    // Code units, as the `[...]` atoms read them without the `u` flag.
    for (let index = 0; index < name.length; index++) {
      const character = name[index] ?? '';
      const next = new Set<number>();
      for (const position of positions) {
        const atom = atoms[position];
        if (!atom?.pattern.test(character)) continue;
        next.add(atom.repeats ? position : position + 1);
      }
      positions = addSkippablePositions(next);
      if (positions.size === 0) return false;
    }
    return positions.has(atoms.length);
  };
};
