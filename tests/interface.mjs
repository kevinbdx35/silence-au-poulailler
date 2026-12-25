// Boutons, options, souris, pause et reprise de partie. Usage : node tests/interface.mjs [chromium|firefox]
import { open } from './harness.mjs';
const name = process.argv[2] ?? 'chromium';
const { page, check, close } = await open(name);
const screen = () => page.evaluate(() => document.body.dataset.screen);
const act = (a) => page.click(`.screen.on [data-act="${a}"]`);
const until = (s) => page.waitForFunction((x) => document.body.dataset.screen === x, s, { timeout: 9000 }).then(() => true, () => false);
const setting = (k) => page.evaluate((x) => JSON.parse(localStorage.getItem('sap.settings.v1'))[x], k);

check('menu affiché', (await screen()) === 'menu');
check('Continuer désactivé sans sauvegarde', await page.isDisabled('#btn-continue'));
await act('controls'); check('Commandes', (await screen()) === 'controls'); await page.keyboard.press('Escape'); check('Échap revient au menu', (await screen()) === 'menu');
await act('options');
for (const k of ['music', 'ambience', 'effects']) {
  await page.locator(`input[name=${k}]`).click();
  check(`option ${k} coupée et enregistrée`, (await setting(k)) === false);
}
await page.waitForTimeout(400);
check('le son est réellement coupé', await page.evaluate(() => ['music', 'ambience', 'effects'].every((b) => __game.audio.bus[b].gain.value < 0.01)));
await page.locator('input[name=cameraSpeed]').fill('140'); check('vitesse des caméras', (await setting('cameraSpeed')) === 140);
await page.locator('.segment label').nth(0).click(); await page.waitForTimeout(500); check('qualité basse', (await setting('quality')) === 'low' && await page.evaluate(() => !__game.composer));
await page.locator('.segment label').nth(2).click(); await page.waitForTimeout(500); check('qualité haute', await page.evaluate(() => !!__game.composer));
await act('defaults'); check('valeurs par défaut', (await setting('music')) === true && (await setting('quality')) === 'medium');
await act('back');
await act('new'); check('nouvelle partie', await until('play'));
await page.waitForTimeout(1200);
const locked = await page.evaluate(() => __game.locked);
check('souris capturée', locked);
const yaw = await page.evaluate(() => __game.player.yaw);
await page.mouse.move(400, 300); await page.mouse.move(520, 320, { steps: 6 });
await page.waitForTimeout(200);
check('la souris tourne la vue', Math.abs((await page.evaluate(() => __game.player.yaw)) - yaw) > 0.01);
const z0 = await page.evaluate(() => { __game.player.yaw = 0; return __game.player.pos.z; });
await page.keyboard.down('z'); await page.waitForTimeout(700); await page.keyboard.up('z');
check('Z fait avancer', (await page.evaluate(() => __game.player.pos.z)) < z0 - 0.5);
await page.evaluate(() => document.exitPointerLock()); // équivaut à Échap, capté par le navigateur
check('Échap met en pause', await until('pause'));
const t = await page.evaluate(() => __game.clock); await page.waitForTimeout(400);
check('le temps est figé en pause', (await page.evaluate(() => __game.clock)) === t);
await act('options'); await act('back'); check('options depuis la pause', (await screen()) === 'pause');
await page.waitForTimeout(1400); // délai de sécurité du navigateur avant une nouvelle capture
await act('resume'); check('reprendre', await until('play'));
await page.waitForTimeout(600);
check('souris recapturée', await page.evaluate(() => __game.locked));
await page.evaluate(() => { __game.missions.add('portail'); document.exitPointerLock(); }); await until('pause');
await act('checkpoint'); check('dernier point de passage', await until('play'));
await page.waitForTimeout(800); await page.evaluate(() => { document.exitPointerLock(); __game.pause(); }); await until('pause');
await act('menu'); check('retour au menu', await until('menu'));
await page.reload(); await until('menu');
check('Continuer activé après rechargement', !(await page.isDisabled('#btn-continue')));
await act('new'); check('confirmation avant écrasement', (await screen()) === 'confirm'); await act('back');
await act('continue'); check('continuer', await until('play'));
check('progression restaurée', await page.evaluate(() => __game.missions.has('portail')));
await page.waitForTimeout(900); await page.evaluate(() => { document.exitPointerLock(); __game.pause(); }); await until('pause'); await act('menu'); await until('menu');
await page.waitForTimeout(700);
await page.evaluate(() => { window.close = () => {}; }); // le navigateur piloté autoriserait la fermeture
await act('quit'); check('Quitter', await until('bye')); await act('menu'); check('revenir au menu', await until('menu'));
await close();
