import { BadRequestException } from '@nestjs/common';

function check(ok: unknown): asserts ok {
  if (!ok) throw new BadRequestException('Invalid record sync');
}

function object(value: unknown): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value));
}

function integer(value: unknown, max = 999999999999, min = 0): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  );
}

const platforms = ['UBER', 'NINETY_NINE'];
const rules = {
  platform: [...platforms, 'UNKNOWN', 'OTHER'],
  source: ['SEEN_OFFER_MANUAL_ACCEPT', 'MANUAL_ENTRY'],
  category: [
    'PLATFORM_FEES',
    'MAINTENANCE',
    'TIRES',
    'WASHING',
    'TOLL',
    'PARKING',
    'OTHER',
  ],
};
const fields = new Map([
  [
    'RIDE',
    [
      'source',
      'platform',
      'pickupM',
      'tripM',
      'distanceM',
      'pickupS',
      'tripS',
      'durationS',
    ],
  ],
  ['DISPLACEMENT', ['distanceM', 'durationS']],
  ['PRIVATE_RIDE', ['distanceM', 'durationS']],
  ['FUEL', ['milliliters', 'platform']],
  ['EXPENSE', ['category', 'platform']],
]);

function validateRow(row: unknown): string {
  object(row);
  const { key, kind, atMs, cents } = row;
  check(typeof key === 'string' && /^[a-f0-9]{64}$/.test(key));
  if (kind === 'DELETE') {
    check(Object.keys(row).length === 2);
    return key;
  }
  check(typeof kind === 'string' && integer(atMs, 253402300799999, 1));
  const allowed = fields.get(kind);
  check(allowed && (cents === undefined || integer(cents)));
  if (kind === 'FUEL' || kind === 'EXPENSE')
    check(integer(cents, 999999999999, 1));
  if (kind === 'RIDE')
    check(row.source && row.platform && row.platform !== 'OTHER');
  if (kind === 'EXPENSE') check(row.category);
  if (kind === 'PRIVATE_RIDE' || kind === 'DISPLACEMENT')
    check(integer(row.durationS));
  for (const [name, value] of Object.entries(row)) {
    if (['key', 'kind', 'atMs', 'cents'].includes(name)) continue;
    check(allowed.includes(name));
    if (name === 'source' || name === 'platform' || name === 'category') {
      check(typeof value === 'string' && rules[name].includes(value));
    } else check(integer(value));
  }
  return key;
}

export function parseSync(input: unknown) {
  object(input);
  const { action, stream, version, seq, changes } = input;
  check(
    version === 1 &&
      typeof stream === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        stream,
      ),
  );
  if (action === 'erase') {
    check(Object.keys(input).length === 3);
    return { action, stream, version } as const;
  }
  const { control, paused, marketVersion } = input;
  if (action === 'policy') {
    check(
      Object.keys(input).length === 6 &&
        integer(control, Number.MAX_SAFE_INTEGER, 1),
    );
    check(
      typeof paused === 'boolean' &&
        (marketVersion === 0 || marketVersion === 1),
    );
    return { action, stream, version, control, paused, marketVersion } as const;
  }
  if (action === 'enable' || action === 'revoke') {
    check(Object.keys(input).length === 3);
    return { action, stream, version } as const;
  }
  check(
    action === 'batch' &&
      (control === undefined
        ? Object.keys(input).length === 5
        : Object.keys(input).length === 6 &&
          integer(control, Number.MAX_SAFE_INTEGER, 1)) &&
      integer(seq, Number.MAX_SAFE_INTEGER, 1),
  );
  check(Array.isArray(changes) && changes.length >= 1 && changes.length <= 50);
  check(new Set(changes.map(validateRow)).size === changes.length);
  return { action, stream, version, seq, changes, control } as const;
}
