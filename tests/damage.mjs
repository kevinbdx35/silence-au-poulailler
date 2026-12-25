// Dégâts des tirs : poules, impacts, objets cassables, remise à neuf. Passer un dossier en argument pour une capture à 375 px.
import { open } from './harness.mjs';
import { bot } from './bot.mjs';
import { HOUSE } from '../src/layout.js';
const { page, check, close } = await open();
const run = await bot(page);
await run(() => {
  const g = __game;
  window.print = () => { // empreinte du décor cassable
    let s = 0;
    for (const m of g.env.hittable) { const a = m.isInstancedMesh ? m.instanceMatrix.array : m.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) s = (s * 31 + Math.round(a[i] * 1000)) % 2147483647; }
    return s + '/' + g.env.glows.filter((x) => x.visible).length + '/' + Object.values(g.env.lights).map((l) => l.alive).join('');
  };
  window.quiet = () => { g.surveillance.alert = 0; };
  window.arm = () => { g.surveillance.setPause(9999); if (!g.weapon.owned) { g.missions.facts.add('fusil'); g.weapon.take(); } T.step(1); };
  window.at = (x, z) => { g.player.spawn(x, z); T.step(0.4); };
  window.fireAt = (x, y, z) => {
    const c = g.camera.position; g.player.yaw = Math.atan2(c.x - x, c.z - z); g.player.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); g.tick(1 / 60);
    quiet(); const n = g.damage.markNext; g.fire(); const m = g.damage.marks[n % g.damage.marks.length], hit = g.damage.markNext > n;
    const r = hit ? { type: Object.keys(g.damage.markMat).find((k) => g.damage.markMat[k] === m.material), pos: m.getWorldPosition(c.clone()).toArray(), door: Object.keys(g.env.doors).find((k) => g.env.doors[k].pivot === m.parent) } : null;
    T.step(0.15); return r;
  };
  window.hen = (i, x, z) => { const h = g.flock.hens[i]; h.position.set(x, 0.04, z); return h; };
});
const before = await run(() => print());
await run(() => arm());

check('impact sur le mur de la maison, au bon endroit', await run((z) => { at(-7, 7); const m = fireAt(-10.6, 1.4, z); return m?.type === 'stone' && Math.hypot(m.pos[0] + 10.6, m.pos[1] - 1.4, m.pos[2] - z) < 0.05; }, HOUSE.z1));
check('impact au sol', await run(() => fireAt(-6, 0, 4)?.pos[1] < 0.1));
check('fenêtre étoilée', await run(() => fireAt(-13.4, 1.4, -0.1)?.type === 'window'));
check('impact fixé à la porte du poulailler', await run(() => { at(13, -17); const m = fireAt(13, 1.5, -21); return m?.type === 'wood' && m.door === 'coop'; }));
check('un mur protège une poule', await run(() => { at(13, -29.5); const h = hen(1, 13, -24); fireAt(13, 0.3, -24); return !h.dead; }));
check('vitre de serre brisée puis traversée', await run(() => {
  at(13.6, -3); const g = __game, m = g.env.hittable.find((x) => x.userData.mat === 'glass'); fireAt(16.5, 1.4, -3.4);
  const n = g.damage.gone.get(m)?.size ?? 0; const again = fireAt(16.5, 1.4, -3.4); return n >= 1 && again !== undefined;
}));
check('planche de clôture arrachée au troisième tir', await run(() => { at(-20, 31); for (let i = 0; i < 3; i++) fireAt(-20.02, 1, 34); return Math.max(...__game.damage.planks.values()) >= 3; }));
const reload = await run(() => { const w = __game.weapon; let i = 0; while (w.ammo > 0 && i++ < 40) fireAt(-20, 0, 32.5); const empty = w.ammo; __game.fire(); T.step(2.2); return { empty, full: w.ammo }; });
check('rechargement automatique', reload.empty === 0 && reload.full === 30, JSON.stringify(reload));

await run(() => { __game.env.setDoor('coop', true, true); at(13, -21.9); });
check('poule abattue et comptée, mission inchangée', await run(() => { const i = __game.missions.index; let h; for (let k = 0; k < 5 && !h?.dead; k++) { for (const c of __game.flock.all) c.position.set(15.5, 0.04, -22.8); h = hen(0, 12, -24.2); fireAt(h.position.x, 0.32, h.position.z); } return h.dead && __game.stats.hens.join() === '0' && __game.missions.index === i && !__game.flock.rooster.dead; }));
check('tirer sur une poule morte ne compte pas deux fois', await run(() => { const p = __game.flock.hens[0].position; fireAt(p.x, 0.15, p.z); return __game.stats.hens.length === 1; }));
check('ampoule du poulailler brisée', await run(() => { fireAt(13, 2.05, -24); return __game.env.lights.coop.alive === 0; }));
check('caméra détruite, même après la veille', await run(() => { const g = __game, c = g.surveillance.cameras[0]; at(4, 12.5); for (let k = 0; k < 4 && !c.broken; k++) { const h = c.head.getWorldPosition(g.camera.position.clone()); fireAt(h.x, h.y, h.z); } g.surveillance.setPause(0); const ok = c.broken && !c.active && g.surveillance.cameras[1].active; g.surveillance.setPause(9999); return ok; }));
const worn = await run(() => print());
check('le décor est bien abîmé', worn !== before);

await page.evaluate(() => __game.respawn()); await page.waitForTimeout(700);
check('dégâts et poule morte conservés après un retour au point de passage', await run(() => __game.flock.hens[0].dead && __game.surveillance.cameras[0].broken && !__game.surveillance.cameras[0].active) && (await run(() => print())) === worn);
await run(() => __game.save());
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('sap.save.v1')); __game.toMenu(); return __game.begin(s); });
check('reprise : poule toujours morte, décor réparé', (await run(() => __game.flock.hens[0].dead && !__game.flock.hens[1].dead)) && (await run(() => print())) === before);
await page.evaluate(() => { __game.toMenu(); return __game.begin(); });
check('nouvelle partie : tout est remis à neuf', (await run(() => __game.flock.all.every((c) => !c.dead) && !__game.stats.hens.length && __game.surveillance.cameras.every((c) => !c.broken) && __game.damage.marks.every((m) => !m.visible))) && (await run(() => print())) === before);

if (process.argv[2]) {
  await page.setViewportSize({ width: 375, height: 740 });
  await run(() => { arm(); __game.env.setDoor('coop', true, true); at(12.4, -22.4); hen(2, 12, -24.4); fireAt(12, 0.32, -24.4); T.step(0.2); __game.composer.render(0.016); });
  await page.screenshot({ path: `${process.argv[2]}/tir-375.png` });
}
await close();
