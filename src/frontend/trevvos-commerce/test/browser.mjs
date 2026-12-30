import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

if (process.env.CI !== 'true' || process.env.DATABASE_URL !==
    'postgres://postgres:commerce_ci@127.0.0.1:5432/commerce_browser?sslmode=disable') {
  throw new Error('Requires the disposable Commerce CI database');
}
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.GOOGLE_CLIENT_ID = process.env.VITE_GOOGLE_CLIENT_ID = 'browser-fixture';
const callback = '/commerce/channels/mercadolivre/oauth/callback';
Object.assign(process.env, {
  ML_ENABLED: 'true', ML_CLIENT_ID: '123', ML_CLIENT_SECRET: 'fixture',
  ML_REDIRECT_URI: 'https://example.org' + callback, ML_KEY_HEX: randomBytes(32).toString('hex'),
});
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) !== 'https://api.mercadolibre.com/oauth/token') return originalFetch(url, options);
  assert.equal(options.body.get('code'), 'fixture-code');
  return Response.json({ user_id: 12345678, access_token: 'fixture-access',
    refresh_token: 'fixture-refresh', expires_in: 21600 });
};
const backend = new URL('../../../backend/', import.meta.url).href;
const requireBackend = createRequire(new URL(backend + 'package.json', import.meta.url));
const { Test } = requireBackend('@nestjs/testing');
const dist = backend + (existsSync(new URL('dist/app.module.js', backend)) ? 'dist/' : 'dist/src/');
const { AppModule } = await import(dist + 'app.module.js');
const { GoogleAuthService } = await import(dist + 'identity/auth/google-auth.service.js');
const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(GoogleAuthService).useValue({
    verifyIdToken: async nonce => ({ issuer: 'https://accounts.google.com',
      subject: 'commerce-browser', email: null, displayName: null, nonce }),
  }).compile();
const app = moduleRef.createNestApplication();
let vite, browser;
try {
  await app.listen(3000, '127.0.0.1');
  vite = await createServer({ mode: 'connected' });
  await vite.listen();
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => console.error(error.message));
  page.on('response', r => { if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname); });
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.google = {accounts:{id:{
      initialize(options){this.options=options},
      renderButton(root){const b=document.createElement('button'); b.textContent='Test login';
        b.onclick=()=>this.options.callback({credential:this.options.nonce}); root.append(b)}
    }}}`,
  }));
  const click = name => page.getByRole('button', {name, exact:true}).click();
  const fill = (key,value) => page.locator('input[name="'+key+'"]').fill(value);
  const save = async () => {
    await click('Salvar');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.getByRole('status').waitFor();
  };
  await page.goto('http://127.0.0.1:5174');
  await click('Test login');
  await click('Criar empresa');
  await fill('name','Loja QA');
  await save();
  await click('Conectar Mercado Livre');
  const link = page.getByRole('link', {name: /Autorizar no Mercado Livre/});
  assert.equal(await link.getAttribute('target'), '_blank');
  const target = new URL(await link.getAttribute('href'));
  assert.equal(target.origin, 'https://auth.mercadolivre.com.br');
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
  const response = await page.request.get('http://127.0.0.1:3000' + callback, {
    params: { state: target.searchParams.get('state'), code: 'fixture-code' },
  });
  assert.equal(response.status(), 200);
  const input = page.getByLabel('Comprovante de autorização');
  await input.fill('invalid');
  assert.ok(await page.getByRole('button', {name:'Confirmar vínculo'}).isDisabled());
  await input.fill((await response.json()).receipt);
  await click('Confirmar vínculo');
  await page.getByText('Vendedor vinculado · 12345678').waitFor();
  await click('Novo produto');
  await fill('name','Teste');
  await fill('sku','CAM-M');
  await fill('variant','Preta M');
  await fill('price','49,90');
  await save();
  await click('Editar preço');
  await fill('price','55,90');
  await save();
  await page.getByText(/55,90/).first().waitFor();
  await page.locator('table').getByRole('button',{name:'Estoque',exact:true}).click();
  await click('Movimentar');
  await fill('quantity','7');
  await save();
  await page.locator('.movement-in').waitFor();
  await click('Movimentar');
  await page.locator('select[name=direction]').selectOption('out');
  await fill('quantity','8');
  await click('Salvar');
  await page.getByText('Estoque insuficiente.').waitFor();
  await click('Cancelar');
  await page.reload();
  await click('Test login');
  await page.getByText('Teste',{exact:true}).waitFor();
  assert.equal(await page.locator('.metric strong').last().innerText(),'7');
  await page.getByText('Vendedor vinculado · 12345678').waitFor();
  await click('Sair');
  await page.getByRole('button',{name:'Test login'}).waitFor();
  assert.equal(await page.getByRole('alert').count(),0);
  console.log('Commerce browser E2E passed');
} finally {
  globalThis.fetch = originalFetch;
  await browser?.close();
  await vite?.close();
  await app.close();
}
