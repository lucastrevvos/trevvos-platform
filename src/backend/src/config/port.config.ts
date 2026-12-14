export function parsePort(value: string | undefined): number {
  const raw = value ?? '3000';

  if (raw.length === 0 || /[^0-9]/.test(raw)) {
    throw new Error('Invalid PORT configuration');
  }

  const port = Number(raw);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT configuration');
  }
  return port;
}
