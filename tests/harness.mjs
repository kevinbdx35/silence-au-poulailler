// Démarre Vite et un navigateur, puis collecte les erreurs JavaScript.
import { createServer } from 'vite';
import * as pw from 'playwright';

export async function open(browserName = 'chromium', viewport = { width: 1280, height: 720 }, device = {}) {
  const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
  await server.listen();
  const browser = await pw[browserName].launch(browserName === 'chromium' ? { args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist'] } : {});
  const page = await browser.newPage({ viewport, ...device });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${server.httpServer.address().port}/`, { timeout: 30000 });
  await page.waitForFunction(() => document.body.dataset.screen !== 'loading', null, { timeout: 60000 });
  let failed = 0;
  const check = (label, ok, info = '') => { if (!ok) failed += 1; console.log(`${ok ? 'OK   ' : 'ECHEC'} ${label}${info === '' ? '' : `  [${info}]`}`); };
  // Une attente dépassée est un échec du test, pas un plantage muet
  process.on('unhandledRejection', (e) => { console.log(`ECHEC ${e.message.split('\n')[0]}`); process.exit(1); });
  process.on('uncaughtException', (e) => { console.log(`ECHEC ${e.message.split('\n')[0]}`); process.exit(1); });
  const close = async () => {
    check('aucune erreur JavaScript', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '));
    await browser.close(); await server.close();
    process.exit(failed ? 1 : 0);
  };
  return { page, check, close };
}
