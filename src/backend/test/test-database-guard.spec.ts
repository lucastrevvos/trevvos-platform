import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { getSafeTestDatabaseUrl } from '../scripts/test-database-guard.mjs';

const applicationHost = 'ep-application-123.us-east-2.aws.neon.tech';
const testHost = 'ep-testing-456.us-east-2.aws.neon.tech';
const password = 'fictional-password-not-for-use';

function environment(): NodeJS.ProcessEnv {
  return {
    DATABASE_URL: `postgresql://application:${password}@${applicationHost}/kmone?sslmode=require`,
    TEST_DATABASE_URL: `postgresql://kmone_test_owner:${password}@${testHost}/kmone_test?sslmode=verify-full`,
    TEST_DATABASE_HOST: testHost,
  };
}

function withTestUrl(change: (url: URL) => void): NodeJS.ProcessEnv {
  const config = environment();
  const url = new URL(config.TEST_DATABASE_URL!);
  change(url);
  return { ...config, TEST_DATABASE_URL: url.href };
}

function expectRejected(config: NodeJS.ProcessEnv): void {
  let failure: unknown;
  try {
    getSafeTestDatabaseUrl(config);
  } catch (error) {
    failure = error;
  }

  expect(failure).toBeInstanceOf(Error);
  if (!(failure instanceof Error))
    throw new Error('Expected a configuration error.');
  expect(failure.message).not.toContain(password);
  expect(failure.message).not.toContain('postgresql://');
  expect(failure.message).not.toContain('postgres://');
}

describe('Test database guard', () => {
  it.each(['postgres:', 'postgresql:'])(
    'should accept an isolated database with protocol %s without changing its URL',
    (protocol) => {
      const config = withTestUrl((url) => {
        url.protocol = protocol;
      });
      expect(getSafeTestDatabaseUrl(config)).toBe(config.TEST_DATABASE_URL);
    },
  );

  it('should accept the optional Neon channel binding parameter', () => {
    const config = withTestUrl((url) => {
      url.searchParams.set('channel_binding', 'require');
    });
    expect(getSafeTestDatabaseUrl(config)).toBe(config.TEST_DATABASE_URL);
  });

  it('should normalize hostname case and a final DNS dot', () => {
    const config = environment();
    config.TEST_DATABASE_HOST = `${testHost.toUpperCase()}.`;
    expect(getSafeTestDatabaseUrl(config)).toBe(config.TEST_DATABASE_URL);
  });

  it.each(['DATABASE_URL', 'TEST_DATABASE_URL', 'TEST_DATABASE_HOST'])(
    'should reject missing %s',
    (name) => {
      const config = environment();
      delete config[name];
      expectRejected(config);
    },
  );

  it.each([
    '',
    ' ',
    'not-a-host',
    `https://${testHost}`,
    `${testHost}:5432`,
    'localhost',
  ])('should reject a malformed approved hostname: %s', (host) => {
    expectRejected({ ...environment(), TEST_DATABASE_HOST: host });
  });

  it('should reject an unauthorized hostname', () => {
    expectRejected(
      withTestUrl((url) => {
        url.hostname = 'ep-other-789.us-east-2.aws.neon.tech';
      }),
    );
  });

  it.each([
    [applicationHost, applicationHost],
    [applicationHost, applicationHost.replace('123.', '123-pooler.')],
    [applicationHost.replace('123.', '123-pooler.'), applicationHost],
  ])(
    'should reject the same endpoint through direct or pooled aliases',
    (appHost, targetHost) => {
      const config = environment();
      config.DATABASE_URL = `postgresql://application:${password}@${appHost}/kmone`;
      config.TEST_DATABASE_URL = `postgresql://kmone_test_owner:${password}@${targetHost}/kmone_test?sslmode=verify-full`;
      config.TEST_DATABASE_HOST = targetHost;
      expectRejected(config);
    },
  );

  it.each(['/kmone', '/kmone_test_extra', '/', '/kmone%5ftest'])(
    'should reject the wrong database: %s',
    (database) => {
      expectRejected(
        withTestUrl((url) => {
          url.pathname = database;
        }),
      );
    },
  );

  it.each(['application_owner', 'postgres', ''])(
    'should reject the wrong role: %s',
    (role) => {
      expectRejected(
        withTestUrl((url) => {
          url.username = role;
        }),
      );
    },
  );

  it('should reject missing credentials', () => {
    expectRejected(
      withTestUrl((url) => {
        url.password = '';
      }),
    );
  });

  it.each(['disable', 'require', 'prefer', 'verify-ca', 'no-verify', ''])(
    'should reject inadequate TLS: %s',
    (mode) => {
      expectRejected(
        withTestUrl((url) => {
          url.searchParams.set('sslmode', mode);
        }),
      );
    },
  );

  it('should reject missing TLS configuration', () => {
    expectRejected(
      withTestUrl((url) => {
        url.search = '';
      }),
    );
  });

  it.each([
    'host',
    'port',
    'user',
    'dbname',
    'ssl',
    'sslrootcert',
    'options',
    'uselibpqcompat',
  ])('should reject a connection override: %s', (parameter) => {
    expectRejected(
      withTestUrl((url) => {
        url.searchParams.set(parameter, 'override');
      }),
    );
  });

  it('should reject an application endpoint override', () => {
    const config = environment();
    config.DATABASE_URL += `&host=${testHost}`;
    expectRejected(config);
  });

  it('should reject duplicate TLS parameters', () => {
    expectRejected(
      withTestUrl((url) => {
        url.searchParams.append('sslmode', 'disable');
      }),
    );
  });

  it.each(['https:', 'mysql:'])(
    'should reject another protocol: %s',
    (protocol) => {
      const config = environment();
      config.TEST_DATABASE_URL = config.TEST_DATABASE_URL!.replace(
        'postgresql:',
        protocol,
      );
      expectRejected(config);
    },
  );

  it.each([
    'not-a-url',
    `postgresql://kmone_test_owner:${password}%ZZ@${testHost}/kmone_test?sslmode=verify-full`,
  ])('should reject malformed URLs without leaking credentials', (url) => {
    expectRejected({ ...environment(), TEST_DATABASE_URL: url });
  });

  it('should reject a malformed application URL', () => {
    expectRejected({ ...environment(), DATABASE_URL: 'invalid' });
  });

  it('should reject nonstandard ports', () => {
    expectRejected(
      withTestUrl((url) => {
        url.port = '5433';
      }),
    );
  });
});

describe('Test database environment loading and CLI', () => {
  const directory = mkdtempSync(join(tmpdir(), 'trevvos-test-database-guard-'));
  const scriptsDirectory = join(directory, 'scripts');
  const modulePath = join(scriptsDirectory, 'test-database-guard.mjs');
  const envPath = join(directory, '.env');
  mkdirSync(scriptsDirectory);
  copyFileSync(
    fileURLToPath(
      new URL('../scripts/test-database-guard.mjs', import.meta.url),
    ),
    modulePath,
  );

  afterAll(() => {
    // Delete only these fixture files, without recursive filesystem operations.
    unlinkSync(envPath);
    unlinkSync(modulePath);
    rmdirSync(scriptsDirectory);
    rmdirSync(directory);
  });

  function run(config: NodeJS.ProcessEnv, args: string[]) {
    const childEnvironment = { ...process.env };
    for (const name of [
      'DATABASE_URL',
      'TEST_DATABASE_URL',
      'TEST_DATABASE_HOST',
    ]) {
      delete childEnvironment[name];
    }
    return spawnSync(process.execPath, args, {
      env: { ...childEnvironment, ...config },
      encoding: 'utf8',
      windowsHide: true,
    });
  }

  it('should allow import without loading environment configuration', () => {
    writeFileSync(envPath, 'TEST_DATABASE_HOST=invalid\n');
    const code = `await import(${JSON.stringify(pathToFileURL(modulePath).href)}); if (process.env.TEST_DATABASE_HOST !== undefined) process.exit(1);`;
    expect(run({}, ['--input-type=module', '--eval', code]).status).toBe(0);
  });

  it('should validate external configuration when the optional dotenv file is absent', () => {
    unlinkSync(envPath);
    const result = run(environment(), [modulePath]);
    expect(result.status).toBe(0);
    writeFileSync(envPath, '');
  });

  it('should load dotenv values when external variables are absent', () => {
    writeFileSync(
      envPath,
      Object.entries(environment())
        .map(([name, value]) => `${name}=${value}`)
        .join('\n'),
    );
    const result = run({}, [modulePath]);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain(password);
  });

  it('should preserve external variables over conflicting dotenv values', () => {
    writeFileSync(
      envPath,
      'DATABASE_URL=invalid\nTEST_DATABASE_URL=invalid\nTEST_DATABASE_HOST=invalid\n',
    );
    expect(run(environment(), [modulePath]).status).toBe(0);
  });

  it.each(['migrate', 'status'])(
    'should reject unsafe configuration before invoking dbmate %s',
    (command) => {
      const result = run(
        { ...environment(), TEST_DATABASE_HOST: applicationHost },
        [modulePath, command],
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Test database guard failed.');
      expect(result.stdout + result.stderr).not.toContain(password);
      expect(result.stdout + result.stderr).not.toContain('postgresql://');
    },
  );

  it('should reject additional CLI arguments', () => {
    expect(
      run(environment(), [modulePath, 'status', '--url=invalid']).status,
    ).toBe(1);
  });
});
