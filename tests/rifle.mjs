// Fin alternative : trouver l'AH416 au potager, abattre Caruso, s'enfuir. Passer un dossier en argument pour des captures.
import { open } from './harness.mjs';
import { bot } from './bot.mjs';
const { page, check, close } = await open();
const run = await bot(page);
const shots = process.argv[2];
const snap = async (name) => { if (!shots) return; await run(() => { for (let i = 0; i < 3; i++) { __game.tick(1 / 60); } __game.composer ? __game.composer.render(0.016) : __game.renderer.render(__game.scene, __game.camera); }); await page.screenshot({ path: `${shots}/${name}.png` }); };

await run(() => __game.surveillance.setPause(9999));
check('pas de fusil au départ', await run(() => { T.tap('r', 'KeyR'); __game.fire(); return !__game.weapon.drawn && __game.weapon.ammo === 30; }));
await run(() => { T.walk([[0, 36.5]]); T.use('gate'); T.step(1); });
const path = await run(() => T.walk([[0, 30], [0.2, 22], [-6, 21], [-12.6, 20.4], [-13.2, 26.2], [-18.2, 26.1]]));
check('l\'épouvantail est accessible à pied', path === null, path ?? '');
await run(() => { T.aim('rifle'); __game.player.torchOn = true; T.step(0.4); });
await snap('fusil-potager');
const took = await run(() => T.use('rifle'));
check('ramasser l\'AH416', took === null, took ?? '');
check('fusil en main, sauvegardé', await run(() => __game.weapon.drawn && JSON.parse(localStorage.getItem('sap.save.v1')).facts.includes('fusil')));
await run(() => { T.step(1); T.look(-9, 1.5, 5, 0.5); });
await snap('fusil-main');
const miss = await run(() => { const g = __game; g.fire(); const a = g.weapon.ammo, al = g.surveillance.alert; g.fire(); return { a, al, b: g.weapon.ammo }; });
check('un tir : une cartouche, alerte en hausse, cadence limitée', miss.a === 29 && miss.al > 0.05 && miss.b === 29, JSON.stringify(miss));
check('R range le fusil et empêche le tir', await run(() => { T.step(0.5); T.tap('r', 'KeyR'); __game.fire(); const ok = !__game.weapon.drawn && __game.weapon.ammo === 29; T.tap('r', 'KeyR'); return ok && __game.weapon.drawn; }));

// Un mur arrête les balles
const aimRooster = () => run(() => { const r = __game.flock.rooster, c = __game.camera.position; __game.player.yaw = Math.atan2(c.x - r.position.x, c.z - r.position.z); __game.player.pitch = Math.atan2(r.position.y + 0.3 - c.y, Math.hypot(r.position.x - c.x, r.position.z - c.z)); T.step(1 / 60); });
await run(() => { __game.surveillance.reset(); __game.surveillance.setPause(9999); __game.player.spawn(13, -29.5); T.step(0.5); }); await aimRooster();
check('un mur arrête la balle', await run(() => { __game.fire(); return !__game.flock.rooster.dead; }));

// Tir réel à la souris, dans le poulailler
await run(() => { const g = __game; g.surveillance.reset(); g.surveillance.setPause(9999); g.env.setDoor('coop', true); g.flock.rooster.reset(); g.player.spawn(13, -21.9); T.step(1); });
await page.mouse.move(640, 360); await page.evaluate(() => __game.lock()); await page.waitForTimeout(500);
check('souris capturée', await run(() => __game.locked));
await aimRooster();
await page.mouse.down(); await page.mouse.up();
check('Caruso abattu au clic gauche', await run(() => __game.flock.rooster.dead && T.facts().includes('abattu')));
await run(() => T.step(0.35)); await snap('coq-touche');
await run(() => T.step(2)); await snap('coq-mort');
check('passage direct à l\'extraction', await run(() => __game.missions.index === 4 && __game.ui.line !== null));
check('il ne ronfle pas et ne se relève pas', await run(() => { T.step(6); return !__game.floaters.list.length && __game.flock.rooster.fall === 1; }));
await run(() => { T.tap('j', 'KeyJ'); });
check('journal adapté', await run(() => { const t = document.getElementById('reader-text').textContent; return /abattu/.test(t) && !/Caruso dort/.test(t); }));
await run(() => { T.tap('j', 'KeyJ'); T.step(0.2); });
await page.evaluate(() => __game.respawn()); await page.waitForTimeout(700);
check('il reste mort après un retour au point de passage', await run(() => __game.flock.rooster.dead && __game.weapon.owned && __game.state === 'playing'));

await run(() => { __game.surveillance.setPause(9999); __game.env.setDoor('coop', true); T.step(1.2); });
const back = await run(() => T.walk([[13, -22.6], [13, -19], [13, -14], [6.4, -8], [4, -2], [1.4, 4], [-0.8, 8], [0, 16], [0.3, 26], [0, 32]]));
check('retour au portail', back === null, back ?? '');
await run(() => T.use('gate')); await run(() => T.step(3));
await page.waitForFunction(() => document.body.dataset.screen === 'ending', null, { timeout: 5000 }).catch(() => {});
check('fin alternative', await run(() => /ne chantera plus/.test(document.getElementById('end-text').textContent)));
await page.evaluate(() => __game.toMenu());
check('nouvelle partie : coq vivant, fusil remis en place', await run(() => !__game.flock.rooster.dead && __game.weapon.prop.visible && !__game.weapon.owned));

// Abattu après la berceuse : le journal ne doit plus dire qu'il dort
const late = await run(async () => {
  const g = __game;
  await g.begin({ mission: 4, facts: ['portail', 'vue_maison', 'vue_abri', 'vue_camera', 'boite', 'fusil', 'berceuse', 'coop_entree', 'journal'] });
  g.surveillance.setPause(9999); T.tap('r', 'KeyR'); T.step(1);
  const r = g.flock.rooster, c = g.camera.position; g.player.yaw = Math.atan2(c.x - r.position.x, c.z - r.position.z); g.player.pitch = Math.atan2(r.position.y + 0.3 - c.y, Math.hypot(r.position.x - c.x, r.position.z - c.z)); T.step(1 / 60);
  g.fire(); T.step(0.2); T.tap('j', 'KeyJ'); const t = document.getElementById('reader-text').textContent; T.tap('j', 'KeyJ');
  return { dead: r.dead, ok: /abattu/.test(t) && !/Caruso dort/.test(t) };
});
check('abattu après la berceuse : journal cohérent', late.dead && late.ok, JSON.stringify(late));
await page.evaluate(() => { localStorage.removeItem('sap.save.v1'); __game.toMenu(); });

if (shots) {
  await page.waitForTimeout(600); await page.click('[data-act=controls]'); await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/commandes.png` });
  await page.setViewportSize({ width: 375, height: 740 }); await page.screenshot({ path: `${shots}/commandes-375.png` });
  await page.click('.screen.on [data-act=back]'); await page.click('[data-act=new]'); await page.waitForTimeout(1500);
  await run(() => { __game.weapon.take(); T.step(1); }); await snap('hud-375');
}
await close();
