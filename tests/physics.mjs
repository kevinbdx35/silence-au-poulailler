// Collisions, déplacements, jauges, détection, alarme et échec.
import { open } from './harness.mjs';
import { bot } from './bot.mjs';
const { page, check, close } = await open();
const run = await bot(page);

// --- Physique, jauges, détection
const solid = await run(() => {
  const g = __game, p = g.player; g.surveillance.setPause(9999);
  const out = {}, tryWalk = (name, sx, sz, tx, tz) => { p.spawn(sx, sz, Math.atan2(sx - tx, sz - tz)); T.down('Shift', 'ShiftLeft'); T.down('z', 'KeyW'); T.step(2.5); T.up('z', 'KeyW'); T.up('Shift', 'ShiftLeft'); out[name] = Math.hypot(tx - sx, tz - sz) - Math.hypot(p.pos.x - sx, p.pos.z - sz) > 0.4; };
  tryWalk('mur de la maison', -5, 5, -5, -3); tryWalk('clôture ouest', -27.5, 25, -33, 25); tryWalk('clôture nord', 6, -31, 6, -37); tryWalk('arbre', -5, 16, -5, 10); tryWalk('établi', 20.5, 15, 24, 15);
  tryWalk('grillage', 9, -12, 9, -18); tryWalk('puits', -21, 14, -21, 7); tryWalk('serre', 14, -3, 20, -3); tryWalk('mur du poulailler', 13, -29.5, 13, -24);
  return out;
});
for (const [k, v] of Object.entries(solid)) check(`collision : ${k}`, v);
const phys = await run(() => {
  const g = __game, p = g.player, r = {};
  p.spawn(0, 30); T.step(0.5); T.tap(' ', 'Space'); T.down(' ', 'Space'); T.step(0.15); r.jump = p.pos.y; T.up(' ', 'Space'); T.step(1); r.land = p.pos.y;
  T.down('Shift', 'ShiftLeft'); T.down('w', 'KeyW'); T.step(1); r.run = p.speed; T.up('w', 'KeyW'); T.up('Shift', 'ShiftLeft'); r.stamina = p.stamina; T.step(4); r.rest = p.stamina;
  for (const [n, k, c] of [['z', 'z', 'KeyW'], ['w', 'w', 'KeyZ'], ['q', 'q', 'KeyA'], ['a', 'a', 'KeyQ'], ['s', 's', 'KeyS'], ['d', 'd', 'KeyD']]) { p.spawn(0, 25); T.down(k, c); T.step(0.6); T.up(k, c); r[n] = [Math.sign(Math.round(p.pos.x * 2)), Math.sign(Math.round((p.pos.z - 25) * 2))].join(); }
  T.tap('f', 'KeyF'); r.torch = p.torchOn; T.tap('f', 'KeyF'); r.torchOff = !p.torchOn;
  p.spawn(6.6, 29.5); const h = p.health; T.hold('z', 1.6); r.nettles = h - p.health; p.health = 100;
  return r;
});
check('saut puis atterrissage', phys.jump > 0.3 && phys.land < 0.05, `${phys.jump.toFixed(2)} m`);
check('sprint et endurance', phys.run > 4.8 && phys.stamina < 90 && phys.rest > phys.stamina + 15, `${phys.run.toFixed(1)} m/s, ${phys.stamina.toFixed(0)} puis ${phys.rest.toFixed(0)}`);
check('ZQSD et WASD', phys.z === '0,-1' && phys.w === '0,-1' && phys.q === '-1,0' && phys.a === '-1,0' && phys.s === '0,1' && phys.d === '1,0');
check('lampe torche avec F', phys.torch && phys.torchOff);
check('les orties blessent', phys.nettles > 0, phys.nettles);

const det = await run(() => {
  const g = __game, p = g.player, s = g.surveillance, r = {}; s.reset();
  const c = s.cameras[0], hold = (x, z, sec) => { let peak = 0; for (let i = 0; i < sec * 60; i++) { p.pos.set(x, 0, z); g.tick(1 / 60); peak = Math.max(peak, s.alert); } return peak; };
  r.checkpoints = []; // aucun point de passage ne doit être surveillé
  for (const [x, z] of [[0, 40.5], [0, 30.5], [18.4, 15], [13, -18], [13, -23]]) { s.reset(); p.spawn(x, z); r.checkpoints.push(+hold(x, z, 20).toFixed(2)); }
  s.reset(); c.phase = 0; p.spawn(2.5, 14.5); r.seen = hold(2.5, 14.5, 0.6); p.spawn(0, 40); T.step(12); r.decay = s.alert;
  s.reset(); p.spawn(2.5, 14.5); const h = p.health; for (let i = 0; i < 60 * 25 && g.stats.alarms === 0; i++) { p.pos.set(2.5, 0, 14.5); g.tick(1 / 60); } r.alarms = g.stats.alarms; r.lost = h - p.health;
  T.step(1.2); return r;
});
check('points de passage hors des faisceaux', det.checkpoints.every((v) => v === 0), det.checkpoints.join(' '));
check('la jauge monte dans un faisceau, puis retombe', det.seen > 0.05 && det.decay === 0, det.seen.toFixed(2));
check('alarme : santé perdue', det.alarms === 1 && det.lost === 34, det.lost);
await page.waitForTimeout(900);
check('retour au point de passage après l\'alarme', await run(() => __game.state === 'playing' && __game.player.pos.z > 38), await run(() => T.pos().join()));
const roam = await run(() => {
  // 25 minutes simulées : aucun volatile ne doit sortir de sa zone ni entrer dans un obstacle
  const bad = new Set(), g = __game, viewer = { x: 13, z: -22.6 };
  for (let i = 0; i < 25 * 60 * 30; i++) {
    if (i % 1500 === 0) g.flock.all[(i / 1500) % 7].startle(viewer);
    g.flock.all.forEach((c, n) => {
      c.update(1 / 30, viewer, g.flock.all);
      const { x, z } = c.position, a = c.area, e = 0.01;
      if (x < a.x0 - e || x > a.x1 + e || z < a.z0 - e || z > a.z1 + e || a.avoid.some((o) => x > o.x0 + e && x < o.x1 - e && z > o.z0 + e && z < o.z1 - e)) bad.add(`${n}: ${x.toFixed(1)},${z.toFixed(1)}`);
    });
  }
  return [...bad].slice(0, 5);
});
check('les volatiles restent dans leur zone (25 min simulées)', roam.length === 0, roam.join(' | '));
const noisy = await run(() => { const g = __game; g.flock.rooster.reset(); g.player.spawn(13, -18); g.scare = 0; g.surveillance.reset(); T.down('Shift', 'ShiftLeft'); T.down('s', 'KeyS'); T.step(1); T.up('s', 'KeyS'); T.up('Shift', 'ShiftLeft'); return [g.flock.rooster.state, g.surveillance.alert]; });
check('Caruso réagit au vacarme', noisy[1] > 0.1, noisy.join());
await run(() => { __game.player.damage(200); T.step(0.1); });
check('échec quand la santé tombe à zéro', await run(() => document.body.dataset.screen === 'failed'));
await page.click('.screen.on [data-act=retry]');
await page.waitForTimeout(700);
check('réessayer relance la partie', await run(() => __game.state === 'playing' && __game.player.health === 100));
await close();
