// Commandes tactiles, sur un téléphone simulé avec de vrais appuis à plusieurs doigts. Usage : node tests/touch.mjs [dossier de captures]
import { open } from './harness.mjs';
const shots = process.argv[2], W = 812, H = 375;
const { page, check, close } = await open('chromium', { width: W, height: H }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const cdp = await page.context().newCDPSession(page), fingers = new Map();
const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers].map(([id, [x, y]]) => ({ id, x, y })) });
const down = (id, x, y) => { fingers.set(id, [x, y]); return send('touchStart'); };
const move = async (id, x, y, n = 5) => { const [a, b] = fingers.get(id); for (let i = 1; i <= n; i++) { fingers.set(id, [a + (x - a) * i / n, b + (y - b) * i / n]); await send('touchMove'); } };
const up = (id) => { fingers.delete(id); return send(fingers.size ? 'touchMove' : 'touchEnd'); };
const wait = (ms) => page.waitForTimeout(ms), g = (f, a) => page.evaluate(f, a);
const centre = async (sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const tap = async (sel) => { const [x, y] = await centre(sel); await page.touchscreen.tap(x, y); await wait(120); };
const shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
const state = () => g(() => document.body.dataset.screen), until = (s) => page.waitForFunction((x) => document.body.dataset.screen === x, s, { timeout: 9000 }).then(() => true, () => false);

check('mode tactile actif', await g(() => document.body.classList.contains('touch')));
check('qualité basse par défaut', await g(() => __game.settings.quality) === 'low');
check('le menu tient sans défiler', await g(() => { const s = document.querySelector('.screen.on'); return s.scrollHeight <= s.clientHeight; }));
await wait(500); await shot('menu');
await tap('.screen.on [data-act=controls]'); await wait(400); await shot('commandes'); check('aucune touche de clavier affichée', !(await page.locator('.screen.on kbd:visible').count())); await tap('.screen.on [data-act=back]');
await tap('.screen.on [data-act=options]'); await wait(400); await shot('options'); check('les options s\'ouvrent en haut', await g(() => document.querySelector('.screen.on h2').getBoundingClientRect().top >= 0)); await page.locator('.screen.on [data-act=back]').tap(); await wait(200);
await tap('.screen.on [data-act=new]'); check('nouvelle partie', await until('play')); await wait(1300); await shot('jeu');
check('pas de demande de souris', !(await page.locator('#capture.on:visible').count()));

const z = () => g(() => __game.player.pos.z), yaw = () => g(() => __game.player.yaw);
await g(() => { __game.surveillance.setPause(9999); __game.player.spawn(0, 30, 0); });
let a = await z(); await down(1, 120, 260); await move(1, 120, 212); await wait(700);
check('le joystick fait avancer', (await z()) < a - 0.6, `${(a - await z()).toFixed(2)} m`); check('sans courir', !(await g(() => __game.player.running)));
const y0 = await yaw(); await down(2, 600, 180); await move(2, 520, 180, 8); check('regarder en marchant, avec deux doigts', (await yaw()) > y0 + 0.2, `${((await yaw()) - y0).toFixed(2)} rad`);
a = await z(); await up(2); await wait(300); check('lever un doigt n\'arrête pas la marche', Math.abs((await z()) - a) > 0.15);
await move(1, 120, 150); await wait(300); check('joystick poussé loin : course', await g(() => __game.player.running)); await shot('course');
await up(1); await wait(500); check('joystick lâché : arrêt', (await g(() => __game.player.speed)) < 0.1);

await tap('#pad-crouch'); check('accroupi', await g(() => __game.player.crouching)); await tap('#pad-crouch'); check('relevé', !(await g(() => __game.player.crouching)));
await tap('#pad-torch'); check('lampe allumée', await g(() => __game.player.torchOn)); await tap('#pad-torch');
const [jx, jy] = await centre('#pad-jump'); await down(3, jx, jy); await wait(130); check('saut', (await g(() => __game.player.pos.y)) > 0.1); await up(3); await wait(900);
check('retour au sol, sans saut répété', (await g(() => __game.player.pos.y)) < 0.05);

check('bouton d\'action masqué sans objet', !(await page.locator('#pad-use').isVisible()));
await g(() => { const p = __game.player; p.spawn(0, 36.2, 0); }); await wait(500);
check('bouton d\'action devant le portail', await page.locator('#pad-use').isVisible(), await page.locator('#pad-use-text').textContent()); await shot('portail');
await tap('#pad-use'); check('le portail s\'ouvre', await g(() => !!__game.env.doors.gateL.target));

check('tir masqué sans fusil', !(await page.locator('#pad-fire').isVisible()) && !(await page.locator('#pad-rifle').isVisible()));
await g(() => __game.takeRifle()); await wait(1200);
if (!(await g(() => __game.weapon.drawn))) await tap('#pad-rifle');
await wait(700); const n = await g(() => __game.weapon.ammo); await shot('fusil');
await tap('#pad-fire'); check('tir', (await g(() => __game.weapon.ammo)) === n - 1);
const [fx, fy] = await centre('#pad-fire'), y1 = await yaw(); await down(4, fx, fy); await move(4, fx - 40, fy); await up(4); check('viser en gardant le doigt sur le tir', (await yaw()) > y1 + 0.1);
await wait(400); await tap('#pad-rifle'); check('fusil rangé', !(await g(() => __game.weapon.drawn)));

await tap('#pad-journal'); check('journal', await until('reader')); await wait(400); await shot('journal');
await page.locator('.screen.on [data-act=close-reader]').tap(); check('journal refermé', await until('play'));
await tap('#pad-pause'); check('pause', await until('pause')); await wait(400); await shot('pause');
await tap('.screen.on [data-act=resume]'); check('reprendre', await until('play')); await wait(300);

check('plein écran en jeu', await g(() => !!document.fullscreenElement));
await g(() => { document.documentElement.requestFullscreen = () => Promise.reject(new Error('refusé')); return document.exitFullscreen(); }); // la suite se joue comme sur un iPhone
check('quitter le plein écran met en pause', await until('pause')); await wait(300);
await tap('.screen.on [data-act=resume]'); check('le jeu reprend sans plein écran', await until('play')); await wait(300);

// Aucun élément ne doit en recouvrir un autre, sur les petits et grands téléphones
for (const [w, h] of [[667, 375], [740, 360], [812, 375], [932, 430]]) {
  await page.setViewportSize({ width: w, height: h }); await g(() => { __game.weapon.toggle(); document.getElementById('pad').classList.add('owned', 'armed'); }); await wait(250);
  const bad = await g(() => {
    const ids = ['.hud-mission', '.hud-detect', '.hud-map', '.hud-vitals', '#stick', '#pad-rifle', '#pad-journal', '#pad-pause', '#pad-fire', '#pad-torch', '#pad-crouch', '#pad-jump', '#pad-use', '#subtitle', '#cam-pause'];
    document.getElementById('pad-use-text').textContent = 'Examiner la boîte à musique'; document.getElementById('sub-text').textContent = 'Le coq. Il chante à trois heures du matin depuis onze nuits. Le village n\'en peut plus.';
    const r = ids.map((s) => [s, document.querySelector(s).getBoundingClientRect()]).filter(([, b]) => b.width), out = [];
    r.forEach(([s, b], i) => { if (b.left < 0 || b.top < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.push(`${s} sort`); for (const [t, c] of r.slice(i + 1)) if (b.left < c.right - 1 && c.left < b.right - 1 && b.top < c.bottom - 1 && c.top < b.bottom - 1) out.push(`${s} et ${t}`); });
    return out.join(', ');
  });
  check(`rien ne se chevauche en ${w} x ${h}`, !bad, bad); if (w === 667) await shot('petit');
}
await page.setViewportSize({ width: 375, height: 812 }); await wait(300);
const t0 = await g(() => __game.clock); await wait(300); check('à la verticale, message et jeu en attente', await page.locator('#rotate').isVisible() && (await g(() => __game.clock)) === t0); await shot('vertical');
await page.setViewportSize({ width: W, height: H }); await wait(400); check('à l\'horizontale, le jeu reprend', !(await page.locator('#rotate').isVisible()) && (await g(() => __game.clock)) > t0);
await close();
