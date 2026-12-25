# Silence au poulailler

Jeu d'infiltration 3D nocturne à la première personne (Three.js, Vite, Web Audio).

Jouer en ligne : https://kevinbdx35.github.io/silence-au-poulailler/

Pour le lancer sur sa machine :

    npm install
    npm run dev

Ouvrez ensuite l'adresse affichée (http://localhost:5173 par défaut) dans Chrome, Edge ou Firefox.

## Commandes

ZQSD ou WASD : se déplacer. Souris : regarder. Shift : courir. C : s'accroupir. Espace : sauter.
E : interagir. F : lampe torche. J : journal. R : sortir ou ranger le fusil. Clic gauche : tirer. Échap : pause.

Sur téléphone, à l'horizontale : pouce gauche pour marcher (pousser loin pour courir), pouce droit pour regarder, boutons à droite.
La qualité basse y est choisie par défaut.

## Deux façons de finir

Endormir Caruso avec la boîte à musique, ou l'abattre avec l'AH416 posé contre l'épouvantail du potager
(sud-ouest du jardin). Le tir mène directement à l'extraction, mais chaque balle qui ne le touche pas fait monter l'alerte.
Les poules peuvent aussi être abattues : elles sont comptées à la fin. Les balles marquent murs, portes, sol et arbres, et brisent
vitres de la serre, lampes, pots, légumes, caméras et radio. Les dégâts restent après une alarme et disparaissent dans une nouvelle partie
ou au chargement d'une sauvegarde (les volailles abattues, elles, sont sauvegardées).

## Où régler quoi

- `src/camera.js` : `CAMERA_CONFIG` (position, balayage, vitesse, cône, portée, état actif) des trois caméras.
- `src/missions.js` : étapes, dialogues, journal.
- `src/weapon.js` : fusil (chargeur, cadence, rechargement, emplacement).
- `src/damage.js` : `SURFACE` (matière touchée), `MARK` (taille des impacts), `FRAGILE` (ce qui casse).
- `src/layout.js` : plan de la propriété, partagé par le décor et la mini-carte.
- `src/game.js` : `QUALITY` (niveaux graphiques ; `air` règle la finesse des ombres de contact et de la brume).
- `src/touch.js` : commandes tactiles (course du joystick, seuil de course, vitesse du regard).
- `src/bake.js` : recette de chaque matière (pierre, bois, galets...), calculée dans des fils séparés par `src/bake.worker.js`.
- `src/weathering.js` : usure des murs, tuiles des toits, intérieur des fenêtres éclairées.
- `src/flora.js` : arbres, buissons, herbe (détail proche et lointain), fleurs, feuilles mortes.
- `src/atmosphere.js` : ombres de contact, brume, halo des lampes, faisceau de la torche.

## Tests

    npx playwright install chromium firefox
    npm test
