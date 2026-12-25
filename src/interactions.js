// Objets utilisables avec la touche E, et contenu des documents examinables.
import * as THREE from 'three';

export const DOCUMENTS = {
  map: { title: 'Carte du jardin', map: true, text: ['Relevé de la propriété Vasseur, nord en haut. Les cônes indiquent les zones balayées par les caméras.', 'La mini-carte affiche désormais les bâtiments et les objectifs.'] },
  docs: { title: 'Ordre de mission : Berceuse', text: ['Cliente : Odile Vasseur, propriétaire des lieux. Elle adore son coq, mais n\'a pas le cœur de lui dire de se taire.', 'Sujet : Caruso, coq de concours. Son horloge interne est déréglée depuis la foire de printemps. Il chante désormais à trois heures du matin.', 'Méthode : lui jouer la mélodie de son enfance, à la boîte à musique. Il s\'endort, son horloge se recale, tout le village dort enfin.', 'Règle absolue : aucun mal, aucune frayeur, aucune plume perdue. Mme Vasseur recompte.'] },
  box: { title: 'Boîte à objets', text: ['Une boîte à musique au cylindre un peu usé. L\'étiquette dit : « Caruso, poussin. Au clair de la lune. »', 'Un thermos de tisane encore chaude. Vous en buvez une gorgée : santé restaurée.', 'Un mot plié : « Merci de refermer derrière vous. O. V. »'] },
  torch: { title: 'Lampe torche longue portée', text: ['Boîtier en aluminium, réflecteur large, piles neuves. Elle remplace votre petite lampe de poche.', 'Touche F pour l\'allumer ou l\'éteindre. Attention : une lampe allumée vous rend plus visible.'] },
};

export class Interactions {
  constructor(game) {
    this.game = game;
    this.current = null;
    this.list = this.#define();
    this.tmp = new THREE.Vector3();
  }

  #define() {
    const g = this.game, { env, missions: m } = g;
    const at = (id, dy = 0) => env.props[id].position.clone().setY(env.props[id].position.y + dy);
    const door = (id, name) => ({ id: `door-${id}`, pos: env.doors[id].pos, reach: 2.5, label: () => `${env.doors[id].target ? 'Fermer' : 'Ouvrir'} ${name}`, use: () => g.toggleDoor(id) });
    return [
      { id: 'gate', pos: new THREE.Vector3(0, 1.3, 34), reach: 3.4,
        label: () => (m.index === 4 ? 'Quitter la propriété' : env.doors.gateL.target ? 'Fermer le portail' : 'Ouvrir le portail'),
        use: () => (m.index === 4 ? g.extract() : g.toggleGate()) },
      door('shed', 'la porte de l\'abri'),
      door('coop', 'la porte du poulailler'),
      { id: 'house', pos: new THREE.Vector3(-9, 1.2, 0.5), reach: 2.4, label: () => 'Essayer la porte', use: () => g.tryHouse() },
      { id: 'map', pos: at('map'), reach: 3, label: () => (m.has('carte') ? 'Relire la carte' : 'Prendre la carte'), use: () => g.examine('map', 'carte', 'Carte du jardin ajoutée') },
      { id: 'docs', pos: at('docs', 0.05), reach: 2.2, label: () => 'Examiner les documents', use: () => g.examine('docs', 'documents', 'Ordre de mission consulté') },
      { id: 'box', pos: at('box', 0.2), reach: 2.2, label: () => (m.has('boite') ? 'Regarder dans la boîte' : 'Ouvrir la boîte'), use: () => g.openBox() },
      { id: 'torch', pos: at('torch'), reach: 2.2, enabled: () => !m.has('torche'), label: () => 'Prendre la lampe torche', use: () => g.takeTorch() },
      { id: 'rifle', pos: at('rifle', 0.25), reach: 2.6, enabled: () => !m.has('fusil'), label: () => 'Prendre l\'AH416', use: () => g.takeRifle() },
      { id: 'radio', pos: at('radio', 0.15), reach: 2.2, label: () => (g.radioCooldown > 0 ? 'Écouter la radio' : 'Demander une veille des caméras'), use: () => g.useRadio() },
      { id: 'well', pos: new THREE.Vector3(-21, 1, 10), reach: 2.3, label: () => 'Regarder dans le puits', use: () => g.say([['Agent Plume', 'Noir, profond, et sans aucun coq.']]) },
      { id: 'rooster', pos: g.flock.rooster.position, dy: 0.45, reach: 3, enabled: () => !m.has('berceuse'),
        label: () => (m.index === 3 ? 'Jouer la berceuse' : 'Observer Caruso'), use: () => g.lullaby() },
    ];
  }

  /** Cherche l'objet visé : le mieux centré dans le regard, à portée et non masqué par un mur. */
  update(player, eye, forward) {
    let best = null, score = 0;
    for (const o of this.list) {
      if (o.enabled && !o.enabled()) continue;
      const v = this.tmp.copy(o.pos);
      if (o.dy) v.y += o.dy;
      const target = v.clone(), d = v.sub(eye).length();
      if (d > o.reach) continue;
      const dot = v.dot(forward) / d;
      if (dot < 0.8 || dot - d * 0.02 < score) continue;
      if (!o.id.startsWith('door') && o.id !== 'gate' && o.id !== 'house' && this.game.env.blocked(eye, target, true)) continue;
      best = o; score = dot - d * 0.02;
    }
    this.current = best;
    return best;
  }
}
