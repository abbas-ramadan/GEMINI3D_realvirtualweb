# realvirtual WEB adapté à GEMINI3D

realvirtual WEB a été adapté au projet **GEMINI3D**, qui développe un jumeau numérique pour l’impression 3D grand format.

Le jumeau numérique combine le modèle 3D de la plateforme, ses métadonnées `rv_extras`, les signaux transmis par MQTT et des fonctions de visualisation et de suivi :

- Échange bidirectionnel des signaux avec un broker MQTT accessible par WebSocket.
- Visualisation des mouvements des axes du robot et commande de la porte de la cellule.
- Affichage en temps réel d’une trajectoire à partir des coordonnées X, Y et Z.
- Chargement et prévisualisation d’un fichier G-code dans la scène 3D.
- Courbes de température et d’humidité, ainsi que suivi des capteurs et des drives.
- Alertes configurées pour les températures et l’humidité.
- Consultation de documents PDF associés aux composants.
- Assistant « Ask AI » de démonstration, avec réponses prédéfinies.

Pour en savoir plus : [gemini3d.fr](https://gemini3d.fr).

## Documentation

- [Guide du projet GEMINI3D](README-GEMINI3D.md)
- [Documentation complète de realvirtual WEB](README-realvirtualweb.md)
