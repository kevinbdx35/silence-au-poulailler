// Pilote de test : envoie de vraies touches et avance la simulation en temps accéléré.
export async function bot(page) {
await page.evaluate(() => {
  const g = window.__game, p = g.player;
  const send = (type, key, code = key) => window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
  const T = (window.T = {
    stopLoop() { g.renderer.setAnimationLoop(null); },
    step(seconds) { for (let i = 0; i < seconds * 60; i++) g.tick(1 / 60); },
    down: (k, c) => send('keydown', k, c), up: (k, c) => send('keyup', k, c),
    tap(k, c) { send('keydown', k, c); send('keyup', k, c); },
    hold(k, s) { this.down(k); this.step(s); this.up(k); },
    pos: () => [+p.pos.x.toFixed(2), +p.pos.z.toFixed(2)],
    /** Marche vers une suite de points en maintenant Z. Renvoie null, ou l'endroit du blocage. */
    walk(points, key = 'z') {
      for (const [x, z] of points) {
        this.down(key);
        let best = 1e9, stuck = 0;
        for (;;) {
          const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.35) break;
          if (d < best - 0.01) { best = d; stuck = 0; } else if (++stuck > 90) { this.up(key); return `bloqué en ${this.pos()} vers ${x},${z}`; }
          p.yaw = Math.atan2(-dx, -dz); p.pitch = 0;
          g.tick(1 / 60);
          if (g.state !== 'playing') { this.up(key); return `état ${g.state} en ${this.pos()}`; }
        }
        this.up(key);
      }
      return null;
    },
    aim(id, x, y, z) {
      const o = g.interactions.list.find((i) => i.id === id);
      const t = x === undefined ? o.pos.clone() : { x, y, z };
      if (o?.dy) t.y += o.dy;
      for (let i = 0; i < 30; i++) { const c = g.camera.position, dx = t.x - c.x, dy = t.y - c.y, dz = t.z - c.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz)); g.tick(1 / 60); }
      return g.interactions.current?.id;
    },
    look(x, y, z, s = 1.2) { for (let i = 0; i < s * 60; i++) { const c = g.camera.position; p.yaw = Math.atan2(c.x - x, c.z - z); p.pitch = Math.atan2(y - c.y, Math.hypot(x - c.x, z - c.z)); g.tick(1 / 60); } },
    use(id) { const got = this.aim(id); if (got !== id) return `visé ${got} au lieu de ${id}`; this.tap('e', 'KeyE'); this.step(0.1); return null; },
    facts: () => [...g.missions.facts],
  });
});
  await page.click('[data-act=new]');
  await page.waitForFunction(() => window.__game.state === 'playing');
  await page.waitForTimeout(1500);
  await page.evaluate(() => T.stopLoop());
  return (fn, arg) => page.evaluate(fn, arg);
}
