import { describe, expect, it } from 'vitest';
import { parsePort } from './port.config.js';

describe('parsePort', () => {
  it('should return 3000 when PORT is undefined', () => {
    expect(parsePort(undefined)).toBe(3000);
  });

  it('should convert a valid PORT to a number', () => {
    expect(parsePort('4000')).toBe(4000);
  });

  it.each(['1', '65535'])('should accept boundary PORT: %s', (value) => {
    expect(parsePort(value)).toBe(Number(value));
  });

  it.each(['', 'banana', '0', '-1', '65536', '3000.5'])(
    'should reject invalid PORT: %s',
    (value) => {
      expect(() => parsePort(value)).toThrow();
    },
  );

  it.each(['0xBB8', '3e3', '3000.0', ' 3000 ', '+3000', '3000\n', ' '])(
    'should reject non-decimal PORT format: %j',
    (value) => {
      expect(() => parsePort(value)).toThrow('Invalid PORT configuration');
    },
  );
});
