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
  await click('Sair');
  await page.getByRole('button',{name:'Test login'}).waitFor();
  assert.equal(await page.getByRole('alert').count(),0);
  console.log('Commerce browser E2E passed');
} finally {
  await browser?.close();
  await vite?.close();
  await app.close();
}
