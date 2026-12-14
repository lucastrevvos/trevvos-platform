import { spawnSync } from 'node:child_process';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';

function required(environment, name) {
  const value = environment[name];

  if (typeof value !== 'string' || !value || value !== value.trim()) {
    throw new Error(`Test database configuration requires a valid ${name}.`);
  }

  return value;
}

function normalizeNeonHost(host) {
  const hostname = host.toLowerCase().replace(/\.$/, '');
  const labels = hostname.split('.');

  if (
    hostname.length > 253 ||
    !hostname.endsWith('.neon.tech') ||
    !labels[0].startsWith('ep-') ||
    labels.some(
      (label) =>
        label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
    )
  ) {
    throw new Error(
      'Test database configuration requires valid Neon hostnames.',
    );
  }

  labels[0] = labels[0].replace(/-pooler$/, '');
  return labels.join('.');
}

function parseDatabaseUrl(value) {
  let url;

  try {
    if (
      /\s/.test(value) ||
      [...value].some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      })
    ) {
      throw new Error('Invalid URL characters.');
    }
    url = new URL(value);
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
  } catch {
    throw new Error('Invalid PostgreSQL URL in test database configuration.');
  }

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.hash ||
    (url.port && url.port !== '5432')
  ) {
    throw new Error('Invalid PostgreSQL URL in test database configuration.');
  }

  // Connection overrides can make drivers connect somewhere other than the
  // URL authority. Reject them for both the application and the test URL.
  const seen = new Set();
  for (const [name, parameter] of url.searchParams) {
    if (
      seen.has(name) ||
      !['sslmode', 'channel_binding'].includes(name) ||
      (name === 'channel_binding' && parameter !== 'require')
    ) {
      throw new Error('Unsupported test database connection parameters.');
    }

    seen.add(name);
  }

  return url;
}

/** Validate configuration only; never connect to the database. */
export function getSafeTestDatabaseUrl(environment) {
  if (environment === undefined) {
    try {
      // Existing process variables take precedence over the optional .env file.
      loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        throw new Error(
          'Unable to load test database environment configuration.',
        );
      }
    }

    environment = process.env;
  }

  const applicationUrl = parseDatabaseUrl(
    required(environment, 'DATABASE_URL'),
  );
  const testDatabaseUrl = required(environment, 'TEST_DATABASE_URL');
  const testUrl = parseDatabaseUrl(testDatabaseUrl);
  const approvedHost = normalizeNeonHost(
    required(environment, 'TEST_DATABASE_HOST'),
  );
  const applicationHost = normalizeNeonHost(applicationUrl.hostname);
  const testHost = normalizeNeonHost(testUrl.hostname);

  if (testHost === applicationHost) {
    throw new Error('Test database must use a separate Neon endpoint.');
  }

  if (testHost !== approvedHost) {
    throw new Error('Test database hostname is not authorized.');
  }

  if (testUrl.pathname !== '/kmone_test') {
    throw new Error('Test database must be kmone_test.');
  }

  if (testUrl.username !== 'kmone_test_owner' || !testUrl.password) {
    throw new Error(
      'Test database requires exclusive kmone_test_owner credentials.',
    );
  }

  if (testUrl.searchParams.get('sslmode') !== 'verify-full') {
    throw new Error('Test database requires sslmode=verify-full.');
  }

  return testDatabaseUrl;
}

if (import.meta.main) {
  try {
    const [command, ...extraArguments] = process.argv.slice(2);
    if (
      extraArguments.length ||
      (command && !['migrate', 'status'].includes(command))
    ) {
      throw new Error('Only migrate and status are supported.');
    }

    const url = getSafeTestDatabaseUrl();
    if (!command) {
      console.log(
        'Test database configuration validated. No connection was made.',
      );
    } else {
      const { resolveBinary } = await import('dbmate');
      const child = spawnSync(
        resolveBinary(),
        [
          '--env',
          'TEST_DATABASE_URL',
          '--env-file',
          process.platform === 'win32' ? 'NUL' : '/dev/null',
          command,
        ],
        {
          cwd: fileURLToPath(new URL('..', import.meta.url)),
          env: { ...process.env, DATABASE_URL: url, TEST_DATABASE_URL: url },
          encoding: 'utf8',
          windowsHide: true,
        },
      );

      // Do not forward database error output: drivers may include credentials.
      if (child.error || child.status !== 0) {
        console.error(
          'dbmate failed. Database error details were suppressed to protect credentials.',
        );
        process.exitCode = child.status || 1;
      } else {
        console.log(`dbmate ${command} completed successfully.`);
      }
    }
  } catch {
    console.error(
      'Test database guard failed. Check the required variables and the approved isolated Neon endpoint.',
    );
    process.exitCode = 1;
  }
}
