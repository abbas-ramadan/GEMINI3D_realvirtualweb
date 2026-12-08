# GEMINI3D — compte rendu fonctionnel

**Projet :** realvirtual WEB  
**État examiné le :** 8 décembre 2026

## 1. Rôle du modèle GEMINI

Les modèles `public/models/GEMINI.glb` et ses variantes fournissent à la fois :

- la géométrie 3D/CAD de la plateforme, utilisée pour son affichage dans le navigateur ;
- les métadonnées `rv_extras`, attachées aux objets du GLB, qui décrivent les composants réels et leurs paramètres.

Au chargement du GLB, le moteur parcourt ces métadonnées et crée les composants correspondants dans realvirtual WEB. Elles permettent notamment de configurer les axes `Drive`, les `Sensor`, les références entre composants et les signaux PLC. Les schémas TypeScript reprennent les noms et propriétés utilisés côté Unity/C#, afin que les données exportées dans le modèle déterminent le comportement du runtime.

Le chargeur crée aussi un `SignalStore` central. Les composants et l’interface HMI peuvent y lire ou y publier les mêmes valeurs, par nom de signal ou par chemin dans la hiérarchie du modèle.

**Fichiers concernés :** [`rv-scene-loader.ts`](src/core/engine/rv-scene-loader.ts), [`rv-component-registry.ts`](src/core/engine/rv-component-registry.ts), [`rv-signal-construction.ts`](src/core/engine/rv-signal-construction.ts), [`rv-signal-store.ts`](src/core/engine/rv-signal-store.ts).

## 2. Échange des données par MQTT

Dans un navigateur, le client MQTT se connecte au broker par **WebSocket** (`ws://` ou `wss://`) avec la bibliothèque mqtt.js. Le lien de connection est à configurer via l'IHM : settings/Interfaces/MQTT/Broker URL (par exemple, ws://localhost:9001). Il s’agit d’un seul client qui peut agir dans les deux sens :

| Topic MQTT (perspective PLC) | Rôle du PLC | Rôle de realvirtual WEB |
|---|---|---|
| `rv/out/<signal>` | Publie une sortie PLC | S’abonne et lit la valeur |
| `rv/in/<signal>` | Lit une entrée PLC | Publie la valeur écrite par le viewer |

Le préfixe `rv/` est configurable via l'IHM : settings/Interfaces/MQTT/Topic Perfix. À la connexion, le viewer s’abonne aux topics correspondants (`rv/#` par défaut) pour découvrir les signaux, notamment au moyen de leurs messages retained. Les données sont transportées sous forme de payloads texte et interprétées comme booléens, entiers ou nombres décimaux. Le client publie les valeurs sortantes avec QoS 1 et retained activé.

Les valeurs reçues alimentent le `SignalStore` avant la mise à jour de la simulation. Les changements écrits dans le viewer sont regroupés puis publiés vers le broker. Les composants peuvent ainsi réagir aux valeurs PLC, tandis que leurs signaux de commande ou d’état peuvent repartir vers le PLC.

La connexion MQTT est une des interfaces industrielles disponibles ; `InterfaceManager` n’en active qu’une à la fois. Les autres types configurables incluent WebSocket Realtime, ctrlX, TwinCAT HMI et KEBA.

**Détail important de l’état actuel :** `stripDirectionPrefix()` retire `in/`, mais le retrait de `out/` est actuellement commenté dans `src/interfaces/mqtt-interface.ts`. Le nom d’un topic `out/...` peut donc conserver ce préfixe côté SignalStore. Deux tests MQTT existants attendent encore l’ancien comportement sans `out/` et échouent pour cette raison.

**Fichiers concernés :** [`mqtt-interface.ts`](src/interfaces/mqtt-interface.ts), [`base-industrial-interface.ts`](src/interfaces/base-industrial-interface.ts), [`interface-settings-store.ts`](src/interfaces/interface-settings-store.ts), [`interface-manager.ts`](src/interfaces/interface-manager.ts), [`rv-signal-store.ts`](src/core/engine/rv-signal-store.ts).

## 3. Fonctions du modèle raccordées aux données

Le module [`index.ts`](src/plugins/models/GEMINI/index.ts) active les plugins spécifiques quand une variante GEMINI reconnue est chargée : alarmes, assistant de démonstration, courbes de température, aperçu G-code, trajectoire et liens AAS.

### Mouvement du robot

Le comportement [`GEMINI.ts`](src/behaviors/GEMINI.ts) associe les valeurs de signaux `J1` à `J6` aux objets d’axe `LINK1` à `LINK6`. Si les drives de ces axes ne sont pas déjà présents, il en crée et les configure avec leur axe de rotation, sens, limites, vitesse et accélération. Lorsqu’une valeur d’axe change dans le `SignalStore`, le drive reçoit une nouvelle cible avec `moveTo()` ; le mouvement est donc animé par le runtime des drives, à partir des consignes reçues, plutôt que rejoué depuis une liste de cibles `IKTarget`.

Le même comportement pilote aussi la porte `PORTE_2` avec le signal `OUVERTURE_PORTE` : `1` commande l’ouverture et `0` la fermeture. Il positionne enfin la caméra sur une vue initiale de la cellule. Ces signaux peuvent provenir du flux MQTT décrit plus haut.

**Fichier concerné :** [`GEMINI.ts`](src/behaviors/GEMINI.ts).

### Aperçu d’un fichier G-code

Le bouton GCode permet de choisir un fichier `.gcode`. Le parseur ne dessine que les segments G0/G1 où l’extrusion augmente (`E`), en tenant compte des modes de coordonnées `G90`/`G91` et d’extrusion `M82`/`M83`. Il convertit les coordonnées millimétriques du fichier vers le repère Three.js, puis place dans la scène un tracé jaune ajusté à la plateforme. C’est une prévisualisation du fichier choisi, distincte de la trajectoire live issue des signaux `x`, `y` et `z`.

**Fichier concerné :** [`gcode-preview-plugin.tsx`](src/plugins/gcode-preview-plugin.tsx).

### Trajectoire en temps réel issue des coordonnées X, Y et Z

La trajectoire live est distincte du chargement d’un G-code : [`trajectory-plugin.tsx`](src/plugins/trajectory-plugin.tsx) s’abonne aux signaux `x`, `y` et `z` du `SignalStore`. Les changements rapprochés sont regroupés, puis les valeurs sont converties (mm vers mètres), inversées/décalées selon le repère de la plateforme. Le plugin échantillonne les coordonnées lorsque son état d’extrusion est actif ; cet état est déterminé par les coordonnées Z et la condition de retour à l’origine du code, et non par un signal d’extrusion dédié.

[`trajectory-renderer.ts`](src/plugins/trajectory/trajectory-renderer.ts) dessine les échantillons sous forme de ligne violette dans la scène. Il utilise un buffer Three.js mis à jour dynamiquement ; dans le plugin GEMINI, la capacité est de 8 000 points et les points les plus anciens sont remplacés lorsque le buffer est plein. Au déchargement du modèle, les abonnements sont retirés et la ligne est effacée.

**Fichiers concernés :** [`trajectory-plugin.tsx`](src/plugins/trajectory-plugin.tsx), [`trajectory-renderer.ts`](src/plugins/trajectory/trajectory-renderer.ts).

### Courbes de données

La courbe GEMINI dédiée collecte et affiche les signaux `TEMP_NOZZLE_1`, `TEMP_NOZZLE_2`, `TEMP_TOP`, `TEMP_BOTTOM`, `TEMP_MARBRE`, `TEMP_CELLULE` et `HUMIDITY_CELLULE`. L’application comporte également des vues de suivi des capteurs et des drives.

**Fichiers concernés :** [`temperature-chart-plugin.tsx`](src/plugins/temperature-chart-plugin.tsx), [`TemperatureChartOverlay.tsx`](src/plugins/demo/TemperatureChartOverlay.tsx), [`SensorChartOverlay.tsx`](src/plugins/demo/SensorChartOverlay.tsx), [`DriveChartOverlay.tsx`](src/plugins/demo/DriveChartOverlay.tsx).

### Documentation PDF

Les objets du modèle associés à des documents peuvent présenter leurs liens PDF dans leur infobulle. Le lecteur peut ouvrir un PDF via URL ou extraire un document d’un paquet AASX. Le mode Documents permet de repérer et isoler les objets qui disposent de liens documentaires.

**Fichiers concernés :** [`aas-link-plugin.tsx`](src/plugins/aas-link-plugin.tsx), [`PdfTooltipSection.tsx`](src/core/hmi/tooltip/PdfTooltipSection.tsx), [`pdf-viewer-store.tsx`](src/core/hmi/pdf-viewer-store.tsx), [`docs-browser-plugin.tsx`](src/plugins/docs-browser-plugin.tsx).

### Alertes

Le plugin d’alertes GEMINI surveille les signaux de température des deux buses, la température de la cellule et son humidité. Les seuils configurés sont :

| Signal | Avertissement | Erreur |
|---|---:|---:|
| `TEMP_NOZZLE_1`, `TEMP_NOZZLE_2` | 255 °C | 280 °C |
| `TEMP_CELLULE` | 35 °C | 45 °C |
| `HUMIDITY_CELLULE` | 65 % | 75 % |

Le panneau classe les erreurs avant les avertissements et relie chaque alarme à l’élément concerné. Une action « Ask AI » fournit des conseils prédéfinis et peut ouvrir la fiche PDF associée.

**Fichier concerné :** [`gemini-alarms-plugin.tsx`](src/plugins/gemini-alarms-plugin.tsx).

### Assistant IA — démonstration

Le bouton « Ask AI » est actuellement une démonstration locale : l’assistant lit quelques signaux de température et d’humidité et choisit une réponse prédéfinie selon des mots-clés dans la question (état, température, humidité, alarmes, G-code ou documents). Il ne s’agit pas encore d’un appel à un service d’IA générative. À distinguer de l’action « Ask AI » du panneau d’alertes, qui affiche des conseils statiques liés à l’alarme sélectionnée.

**Fichier concerné :** [`gemini-assistant-plugin.tsx`](src/plugins/gemini-assistant-plugin.tsx).

## 4. Lancer et vérifier le projet

Prérequis : Node.js 18 ou ultérieur.

```powershell
npm install
npm run dev
```

Le serveur Vite permet de lancer l’application en développement. La communication MQTT depuis le navigateur requiert un broker accessible par WebSocket.

Pour générer et prévisualiser le build :

```powershell
npm run build
npm run preview
```

Commandes de vérification :

```powershell
npm test
npx tsc --noEmit
```

## 5. Résultats des vérifications effectuées

- **Build (`npm run build`) : réussi.** Le catalogue local a été généré avec 12 entrées. Vite a signalé des avertissements de découpage des modules et de bundles JavaScript supérieurs à 500 kB, sans empêcher la génération.
- **Tests (`npm test`) : partiellement réussis.** 299 fichiers réussis et 18 en échec ; 3 467 tests réussis, 23 en échec, 1 ignoré et 2 « todo ». Les 21 tests GLB n’ont pas trouvé `public/models/tests.glb`. Quinze suites n’ont pas pu charger leurs modules de test depuis le serveur navigateur Vitest. Les deux autres échecs MQTT sont liés à l’attente de l’ancien retrait du préfixe `out/`.
- **TypeScript (`npx tsc --noEmit`) : non validé.** La configuration demande `ignoreDeprecations: "6.0"`, valeur rejetée (`TS5103`) par la version installée TypeScript 5.9.3.

## 6. Changements de travail recensés

Les changements observés dans le dépôt incluent :

- dans `src/interfaces/mqtt-interface.ts`, l’ajout de la signature de l’événement `connect` et le comportement actuel concernant le préfixe `out/`, décrit plus haut ;
- la suppression de prototypes/essais sous `GEMINI/testing/` (`gcodeVF1.ts`, `test.ts`, `teste.ts`, `testtttttt.ts` et les deux fichiers sous `trajectory/`).

Ces suppressions concernent les anciens fichiers d’essai ; les fonctionnalités décrites dans ce compte rendu sont portées par les plugins et composants de `src/`.
