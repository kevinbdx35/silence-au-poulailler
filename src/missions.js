// Scénario : missions, étapes, dialogues et journal. Aucune dépendance au rendu.
import { CAMERA_CONFIG } from './camera.js';

const C = 'Contrôle', A = 'Agent Plume';
const cam = CAMERA_CONFIG[0];

/**
 * Une étape est validée quand tous ses « faits » (needs) sont acquis.
 * spots : repères affichés à l'écran. scan : à observer du regard. zone : à atteindre à pied.
 */
export const MISSIONS = [
  {
    code: 'MISSION 01', title: 'ARRIVÉE', checkpoint: [0, 40.5, 0],
    intro: [[C, 'Agent Plume, ici Contrôle. Vous êtes devant la propriété Vasseur. Tout le monde dort, sauf Caruso.'], [A, 'Caruso ?'], [C, 'Le coq. Il chante à trois heures du matin depuis onze nuits. Le village n\'en peut plus.'], [C, 'Poussez le portail, puis observez le jardin depuis l\'allée. Gardez vos distances avec les caméras.']],
    steps: [
      { id: 'entrer', label: 'Franchir le portail', needs: ['portail'], spots: [{ fact: 'portail', x: 0, y: 1.6, z: 34, label: 'Portail', zone: { x: 0, z: 31.6, r: 2.4 } }] },
      { id: 'observer', label: 'Observer le jardin', needs: ['vue_maison', 'vue_abri', 'vue_camera'], spots: [
        { fact: 'vue_maison', x: -9, y: 3.4, z: 0.5, label: 'Maison', scan: { max: 48, dot: 0.985 } },
        { fact: 'vue_abri', x: 19.5, y: 2, z: 15, label: 'Abri', scan: { max: 42, dot: 0.985 } },
        { fact: 'vue_camera', x: cam.x, y: cam.h, z: cam.z, label: 'Caméra', scan: { max: 42, dot: 0.985 } }] },
    ],
    journal: 'Entré par le portail. Trois caméras balaient le terrain, leur faisceau est visible. Les buissons cachent un agent accroupi.',
  },
  {
    code: 'MISSION 02', title: 'EXPLORATION', checkpoint: [0, 30.5, 0],
    intro: [[C, 'Bonne vue d\'ensemble. Une équipe a déposé votre matériel dans l\'abri de jardin, à l\'est de l\'allée.'], [C, 'Prenez la carte, lisez les documents et ouvrez la boîte. Tout y est.']],
    steps: [
      { id: 'abri', label: 'Entrer dans l\'abri', needs: ['abri'], spots: [{ fact: 'abri', x: 17, y: 1.5, z: 15, label: 'Abri', zone: { x: 20, z: 15, r: 2.3 } }] },
      { id: 'carte', label: 'Récupérer la carte', needs: ['carte'], spots: [{ fact: 'carte', x: 22.9, y: 1.6, z: 15.2, label: 'Carte', near: true }] },
      { id: 'documents', label: 'Examiner les documents', needs: ['documents'], spots: [{ fact: 'documents', x: 20.1, y: 0.9, z: 16.9, label: 'Documents', near: true }] },
      { id: 'boite', label: 'Ouvrir la boîte', needs: ['boite'], spots: [{ fact: 'boite', x: 22.4, y: 1.1, z: 14.4, label: 'Boîte', near: true }] },
    ],
    journal: 'Matériel récupéré : carte du jardin, boîte à musique, thermos. La cliente est la propriétaire elle-même. Consigne : ne pas réveiller la maison, ne pas brusquer le coq.',
  },
  {
    code: 'MISSION 03', title: 'RECONNAISSANCE', checkpoint: [18.4, 15, Math.PI / 2],
    intro: [[A, 'Une boîte à musique. C\'est ça, le plan ?'], [C, 'Caruso s\'est endormi avec cette mélodie toute son enfance. Faites-nous confiance.'], [C, 'Faites d\'abord le tour du terrain. Repérez les bâtiments et trouvez le poulailler. La radio de l\'abri peut mettre les caméras en veille.']],
    steps: [
      { id: 'jardin', label: 'Explorer le jardin', needs: ['potager', 'puits', 'verger'], spots: [
        { fact: 'potager', x: -14.5, y: 1.2, z: 21.5, label: 'Potager', zone: { x: -14.5, z: 21.5, r: 3.4 } },
        { fact: 'puits', x: -21, y: 1.6, z: 10, label: 'Puits', zone: { x: -20.5, z: 11, r: 3.2 } },
        { fact: 'verger', x: -15, y: 1.8, z: -21, label: 'Verger', zone: { x: -14.5, z: -20.5, r: 4.6 } }] },
      { id: 'batiments', label: 'Identifier les bâtiments', needs: ['id_maison', 'id_abri', 'id_serre'], spots: [
        { fact: 'id_maison', x: -9, y: 2.4, z: 0.5, label: 'Maison', scan: { max: 13, dot: 0.93 } },
        { fact: 'id_abri', x: 17, y: 1.8, z: 15, label: 'Abri', scan: { max: 9, dot: 0.9 } },
        { fact: 'id_serre', x: 19, y: 1.8, z: -1, label: 'Serre', scan: { max: 11, dot: 0.92 } }] },
      { id: 'poulailler', label: 'Découvrir le poulailler', needs: ['poulailler'], spots: [{ fact: 'poulailler', x: 13, y: 2.2, z: -15, label: 'Poulailler', zone: { x: 13, z: -14.6, r: 4.4 } }] },
    ],
    journal: 'Terrain reconnu : maison, abri, serre, potager, puits et verger. Le poulailler occupe l\'angle nord-est. Caruso y dirige six poules.',
  },
  {
    code: 'MISSION 04', title: 'OBJECTIF', checkpoint: [13, -18, 0],
    intro: [[C, 'Vous y êtes. Entrez sans courir : au moindre vacarme, Caruso donnera l\'alerte.'], [C, 'Approchez-vous de lui et remontez la boîte à musique.']],
    steps: [
      { id: 'entree', label: 'Entrer dans le poulailler', needs: ['coop_entree'], spots: [{ fact: 'coop_entree', x: 13, y: 1.4, z: -21, label: 'Poulailler', zone: { x: 13, z: -23.6, r: 2.2 } }] },
      { id: 'berceuse', label: 'Jouer la berceuse à Caruso', needs: ['berceuse'], spots: [{ fact: 'berceuse', rooster: true, label: 'Caruso' }] },
      { id: 'journal', label: 'Mettre à jour le journal (J)', needs: ['journal'], after: 'berceuse', spots: [] },
    ],
    journal: 'Berceuse jouée jusqu\'à la dernière note. Caruso dort, bec sous l\'aile. Aucune plume froissée.',
  },
  {
    code: 'MISSION 05', title: 'EXTRACTION', checkpoint: [13, -23, Math.PI],
    intro: [[C, 'Magnifique. Le village entier vous remercie, en ronflant.'], [C, 'Attention, une lumière vient de s\'allumer dans la maison et les caméras accélèrent. Rejoignez le portail.'], [A, 'Je file. Sur la pointe des pieds.']],
    introShot: [[C, 'Agent Plume, c\'était un coup de feu ?'], [A, 'Caruso ne chantera plus.'], [C, 'Ce n\'était pas le plan. Toute la maison est debout et les caméras accélèrent. Filez au portail.']],
    steps: [{ id: 'sortie', label: 'Rejoindre le portail', needs: ['sortie'], spots: [{ fact: 'sortie', x: 0, y: 1.5, z: 33.6, label: 'Extraction' }] }],
    journal: 'Extraction par le portail. Mission accomplie.',
  },
];

/** Entrée du journal si Caruso a été abattu au fusil. */
export const SHOT_JOURNAL = { head: 'MISSION 04 : OBJECTIF', body: 'Caruso abattu à l\'AH416. Le village dormira, mais Mme Vasseur avait demandé l\'inverse.' };

/** Petites phrases déclenchées par un fait, une seule fois. */
export const REACTIONS = {
  vue_camera: [[C, 'Vous voyez ce faisceau ? Tant que vous restez dehors, vous n\'existez pas.']],
  fusil: [[A, 'Un AH416 dans un potager. Drôle d\'engrais.'], [C, 'Ce n\'est pas dans l\'ordre de mission. Et ça s\'entend de très loin.']],
  abri: [[A, 'Ça sent le terreau et le vieux bois.']],
  puits: [[A, 'Un puits à souhaits. Je souhaite le silence.']],
  potager: [[A, 'Joli potager. L\'épouvantail me regarde. On dirait qu\'il cache quelque chose.']],
  verger: [[A, 'Des pommiers. Dommage, je suis en service.']],
  id_serre: [[C, 'La serre. Fragile et bruyante, évitez de vous y appuyer.']],
  poulailler: [[A, 'Poulailler en vue. Il y a de la lumière, et quelqu\'un qui se prend pour un ténor.']],
  coop_entree: [[A, 'Bonsoir, Caruso.']],
};

export class MissionManager {
  constructor() {
    this.onStep = this.onStart = this.onComplete = this.onFact = () => {};
    this.reset();
  }
  reset() { this.index = 0; this.facts = new Set(); this.done = new Set(); this.pending = 0; this.progress = {}; this.finished = false; }
  restore(save) { this.reset(); this.index = Math.min(Math.max(0, save.mission), MISSIONS.length - 1); this.facts = new Set(save.facts); this.#evaluate(true); }

  get current() { return MISSIONS[this.index]; }
  has(f) { return this.facts.has(f); }
  start() { this.onStart(this.current); this.#evaluate(); }

  stepState(step) {
    const n = step.needs.filter((f) => this.facts.has(f)).length;
    return { done: n === step.needs.length, count: n, total: step.needs.length, locked: !!step.after && !this.facts.has(step.after) };
  }

  /** Enregistre un fait, même acquis en avance sur le scénario. */
  add(fact) {
    if (this.facts.has(fact)) return false;
    this.facts.add(fact);
    this.onFact(fact);
    this.#evaluate();
    return true;
  }

  /** Caruso abattu : l'objectif est réglé, on passe directement à l'extraction. */
  shot() {
    this.facts.add('abattu'); this.facts.add('berceuse');
    if (this.index === MISSIONS.length - 1) return;
    this.index = MISSIONS.length - 1; this.pending = 0; this.done.clear();
    this.start();
  }

  #evaluate(silent = false) {
    if (this.finished) return;
    let all = true;
    for (const s of this.current.steps) {
      if (!this.stepState(s).done) { all = false; continue; }
      if (!this.done.has(s.id)) { this.done.add(s.id); if (!silent) this.onStep(s); }
    }
    if (all && !this.pending) this.pending = 1.6; // courte respiration avant la mission suivante
  }

  /** Repères encore à atteindre pour la mission en cours. */
  spots() {
    if (this.finished) return [];
    return this.current.steps.flatMap((s) => (this.stepState(s).locked ? [] : s.spots.filter((p) => !this.facts.has(p.fact))));
  }

  update(dt, player, forward) {
    for (const s of this.spots()) {
      if (s.zone && Math.hypot(player.x - s.zone.x, player.z - s.zone.z) < s.zone.r) this.add(s.fact);
      if (s.scan) {
        const dx = s.x - player.x, dy = s.y - player.y, dz = s.z - player.z, d = Math.hypot(dx, dy, dz);
        const on = d < s.scan.max && (dx * forward.x + dy * forward.y + dz * forward.z) / d > s.scan.dot;
        const p = Math.min(1, Math.max(0, (this.progress[s.fact] ?? 0) + (on ? dt / 0.9 : -dt)));
        this.progress[s.fact] = p;
        if (p >= 1) this.add(s.fact);
      }
    }
    if (this.pending > 0) {
      this.pending -= dt;
      if (this.pending <= 0) this.#advance();
    }
  }

  #advance() {
    this.pending = 0;
    const ended = this.current;
    this.onComplete(ended, this.index);
    if (this.index === MISSIONS.length - 1) { this.finished = true; return; }
    this.index += 1;
    this.done.clear();
    this.start();
  }
}
