// Joue la partie entière au clavier, en temps simulé.
import { open } from './harness.mjs';
import { bot } from './bot.mjs';
const { page, check, close } = await open();
const run = await bot(page);
const noErr = (label, r) => check(label, r === null, r ?? '');

// --- Mission 1
check('départ : mission 1', await run(() => __game.missions.index === 0));
const shut = await run(() => T.walk([[0, 30]]));
check('le portail fermé bloque le joueur', /bloqué/.test(shut ?? ''), shut);
noErr('ouvrir le portail avec E', await run(() => T.use('gate')));
await run(() => { __game.surveillance.setPause(9999); T.step(1); });
noErr('franchir le portail', await run(() => T.walk([[0, 30]])));
await run(() => { T.look(-9, 3.4, 0.5); T.look(19.5, 2, 15); T.look(4.2, 4, 9.2); T.step(2); });
check('mission 2 débloquée', await run(() => __game.missions.index === 1));

// --- Mission 2
noErr('marcher jusqu\'à l\'abri', await run(() => T.walk([[0, 16.4], [6, 14.8], [12, 15.2], [15.9, 15]])));
const wood = await run(() => T.walk([[19, 15]]));
check('la porte fermée de l\'abri bloque', /bloqué/.test(wood ?? ''), wood);
noErr('ouvrir l\'abri', await run(() => T.use('door-shed')));
noErr('entrer dans l\'abri', await run(() => { T.step(1); return T.walk([[20.6, 15]]); }));
for (const [id, fact] of [['map', 'carte'], ['box', 'boite'], ['torch', 'torche'], ['radio', null], ['docs', 'documents']]) {
  if (id === 'radio') await run(() => T.walk([[21, 15.6]]));
  if (id === 'docs') await run(() => T.walk([[20.2, 15.6]]));
  if (id === 'torch') await run(() => T.walk([[21, 14]]));
  noErr(`examiner : ${id}`, await run((i) => T.use(i), id));
  await run(() => T.step(1.2));
  if (id !== 'radio') { check(`  document affiché : ${id}`, await run(() => document.body.dataset.screen === 'reader')); await run(() => { T.tap('e', 'KeyE'); T.step(0.2); }); check(`  acquis : ${fact}`, await run((f) => T.facts().includes(f), fact)); }
  else check('  la radio met les caméras en veille', await run(() => __game.surveillance.cameras.every((c) => !c.active) && __game.surveillance.pause > 25 && __game.surveillance.pause <= 30));
}
await run(() => { T.step(2); __game.surveillance.setPause(9999); });
check('mission 3 débloquée', await run(() => __game.missions.index === 2));
check('sauvegarde écrite', await run(() => JSON.parse(localStorage.getItem('sap.save.v1')).mission === 2));

// --- Mission 3
noErr('sortir, puis potager', await run(() => T.walk([[18.4, 15], [15.6, 15], [12, 15.2], [6, 14.8], [0.4, 21.5], [-6, 21], [-13.2, 20.6]])));
noErr('puits', await run(() => T.walk([[-13, 19], [-16, 14.5], [-19.2, 12.4]])));
noErr('maison', await run(() => T.walk([[-14, 6.5], [-9, 4.6]])));
await run(() => T.look(-9, 2.4, 0.5));
noErr('verger', await run(() => T.walk([[-0.6, 6.5], [0.8, 0.5], [0.6, -8], [-1, -11], [-5, -17], [-12, -22.5]])));
noErr('serre', await run(() => T.walk([[-5, -17], [-1, -11], [3.6, -3], [9, 0.8], [14.2, 3.4]])));
await run(() => T.look(19, 1.8, -1));
noErr('abri vu de l\'extérieur', await run(() => T.walk([[13.5, 7.5], [11.5, 14]])));
await run(() => T.look(17, 1.8, 15));
noErr('poulailler', await run(() => T.walk([[13.4, 7.5], [14.2, 3.4], [9, 0.8], [4, -2], [6.4, -7], [11, -12], [13, -13.6]])));
await run(() => T.step(2));
check('mission 4 débloquée', await run(() => __game.missions.index === 3), await run(() => T.facts().join(',')));

// --- Mission 4
noErr('traverser l\'enclos', await run(() => T.walk([[13, -15], [13, -19.9]])));
noErr('ouvrir le poulailler', await run(() => T.use('door-coop')));
noErr('entrer dans le poulailler', await run(() => { T.step(1.2); return T.walk([[13, -22.6]]); }));
const life = await run(() => {
  const r = __game.flock.rooster, seen = new Set(); const a = r.position.clone(); let far = 0, yaw = [9, -9];
  const all = () => ['walk', 'peck', 'crow', 'flap'].every((s) => seen.has(s));
  // Comportements tirés au sort : une minute au moins, cinq au plus
  for (let i = 0; i < 60 * 60 || (i < 60 * 300 && !all()); i++) { __game.tick(1 / 60); seen.add(r.state); far = Math.max(far, r.position.distanceTo(a)); yaw = [Math.min(yaw[0], r.lookYaw), Math.max(yaw[1], r.lookYaw)]; }
  return { ok: all() && far > 0.5 && yaw[1] - yaw[0] > 0.4, info: `${[...seen].join(' ')}, ${far.toFixed(1)} m, tête ${(yaw[1] - yaw[0]).toFixed(1)} rad` };
});
check('le coq marche, picore, chante, bat des ailes et tourne la tête', life.ok, life.info);
noErr('approcher Caruso et jouer la berceuse', await run(() => {
  const r = __game.flock.rooster;
  for (let k = 0; k < 12; k++) { if (__game.player.pos.distanceTo(r.position) > 2.2) { T.walk([[r.position.x + (r.position.x > 12.5 ? -0.8 : 0.8), r.position.z]]); } if (T.aim('rooster') === 'rooster') break; }
  return T.use('rooster');
}));
check('cinématique en cours', await run(() => __game.state === 'cutscene'));
await run(() => T.step(11));
check('Caruso dort paisiblement', await run(() => __game.flock.rooster.sleeping && T.facts().includes('berceuse')));
await run(() => { T.tap('j', 'KeyJ'); T.step(0.2); });
check('journal ouvert et complété', await run(() => document.body.dataset.screen === 'reader' && /Caruso dort/.test(document.getElementById('reader-text').textContent)));
await run(() => { T.tap('j', 'KeyJ'); T.step(2); });
check('mission 5 débloquée', await run(() => __game.missions.index === 4));

// --- Mission 5
await run(() => { __game.surveillance.setPause(9999); T.step(4); });
noErr('retour au portail', await run(() => T.walk([[13, -22.6], [13, -19], [13, -14], [6.4, -8], [4, -2], [1.4, 4], [-0.8, 8], [0, 16], [0.3, 26], [0, 32]])));
noErr('quitter la propriété', await run(() => T.use('gate')));
await run(() => T.step(3));
await page.waitForFunction(() => document.body.dataset.screen === 'ending', null, { timeout: 5000 }).then(() => check('écran de fin affiché', true), () => check('écran de fin affiché', false));
check('la sauvegarde est effacée à la fin', await run(() => localStorage.getItem('sap.save.v1') === null));

await close();
