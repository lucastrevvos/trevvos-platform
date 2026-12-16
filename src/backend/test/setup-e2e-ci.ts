// Separate setup for a disposable GitHub-hosted PostgreSQL service.
// The normal Neon test guard is unchanged. Never accept an arbitrary DB URL.
const expected = 'postgresql://kmone_ci:kmone_ci_fixture@127.0.0.1:55432/kmone_ci?sslmode=disable';
if (
  process.env.GITHUB_ACTIONS !== 'true' ||
  process.env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
  process.env.DATABASE_URL !== expected
) {
  throw new Error('CI integration tests require the isolated GitHub-hosted PostgreSQL service.');
}

process.env.DATABASE_URL = expected;
process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
process.env.GOOGLE_CLIENT_ID = 'ci-fixture.apps.googleusercontent.com';
process.env.TRUST_AZURE_PROXY = 'false';
