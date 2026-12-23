# SAM — Smart Artificial Mind

SAM est un compagnon IA personnel francophone. Cette première version propose une interface de conversation locale, une personnalité configurable, une mémoire explicite et une lecture vocale facultative. Un parcours de spécialisation QLoRA est préparé dans `training/`.

## Démarrer sur Windows

Installez [Node.js](https://nodejs.org/) 22.13 ou une version plus récente. Dans PowerShell, ouvrez le dossier du projet puis lancez

```powershell
npm start
```

Ouvrez [SAM](http://127.0.0.1:3000). Le démarrage utilise Ollama par défaut. Aucune installation de paquet npm n’est nécessaire. Arrêtez le serveur avec Ctrl+C.

## Activer un vrai modèle local

1. Installez [Ollama](https://ollama.com/download) et ouvrez l’application.
2. Téléchargez le modèle une fois avec `ollama pull qwen3:4b-instruct-2507-q4_K_M`.
3. Lancez SAM depuis le même terminal avec

```powershell
npm start
```

Pour utiliser uniquement les réponses de démonstration, définissez `SAM_MODE` sur `demo` avant le démarrage.

L’état du moteur apparaît en haut de l’interface. Le modèle choisi représente environ 2,5 Go de téléchargement. La mémoire nécessaire en fonctionnement dépend aussi du contexte et du matériel. La GTX 1660 Super mentionnée dans le cahier des charges reste à vérifier en pratique.

Pour essayer Phi avec les mêmes questions

```powershell
ollama pull phi4-mini:3.8b
$env:SAM_MODEL = "phi4-mini:3.8b"
npm start
```

Arrêtez SAM avant de changer de modèle. Pour revenir à Qwen, définissez `SAM_MODEL` sur le nom indiqué plus haut. Les variables PowerShell restent actives dans le terminal courant. `PORT` permet de choisir un autre port local. `SAM_DB` permet de choisir un autre fichier de mémoire.

## Comparer les modèles

Après avoir téléchargé les deux modèles, lancez

```powershell
node scripts/compare.js qwen3:4b-instruct-2507-q4_K_M phi4-mini:3.8b
```

Le programme affiche les réponses aux mêmes huit questions et le temps écoulé pour chacune. Comparez la qualité du français, la concision et la capacité à reconnaître un souvenir absent. Le premier chargement peut prendre davantage de temps.

## Conversations et mémoire

- Les conversations sont conservées dans SQLite si l’historique est activé. Les vingt derniers messages au maximum sont proposés au moteur, avec une limite supplémentaire de longueur du contexte.
- Un souvenir est enregistré uniquement après une action explicite dans **Mémoire**. Le bouton **Ajouter à la mémoire** prépare le texte pour relecture avant enregistrement.
- Les souvenirs peuvent être consultés, modifiés et supprimés. Ils sont stockés dans `data/sam.sqlite` par défaut. Les souvenirs sont sélectionnés selon les mots du dernier message, dans la limite du contexte.
- Le fichier `config/personality.txt` définit l’identité commune à l’application et à l’entraînement.
- La lecture vocale utilise une voix française locale proposée par le navigateur, lorsqu’elle existe. Elle se déclenche au clic sur **Écouter**. La dictée et la lecture automatique sont disponibles selon le navigateur. Le bouton du micro interrompt la lecture en cours.

## Organisation

| Dossier | Rôle |
| --- | --- |
| `src/` | Serveur local, moteur Ollama, personnalité et mémoire SQLite |
| `public/` | Interface adaptative en français |
| `config/` | Identité de SAM |
| `training/` | Exemples et scripts QLoRA, validation et fusion |
| `test/` | Tests automatisés |

Cette version utilise Node.js et une interface web pour obtenir rapidement un prototype exécutable. Les applications Windows Tauri et Android Kotlin restent à réaliser. Le serveur actuel est destiné à un usage individuel sur le PC et écoute uniquement sur la boucle locale. L’interface s’adapte aux petits écrans, mais Android ne peut pas accéder directement à ce serveur depuis un autre appareil.

## Étapes du projet

1. **Identité** — personnalité et limites définies dans `config/personality.txt`.
2. **Modèle** — intégration Ollama disponible. Comparer Qwen et Phi sur les mêmes questions et relever qualité, vitesse et mémoire.
3. **Entraînement** — scripts et petit jeu d’exemples disponibles dans [le guide QLoRA](training/README.md). Entraînement et intégration du modèle spécialisé à valider sur un GPU adapté.
4. **Mémoire** — gestion manuelle persistante disponible. La recherche par mots est disponible. Évaluer PostgreSQL si plusieurs appareils sont nécessaires.
5. **Voix** — lecture configurable, dictée et interruption disponibles selon le navigateur.
6. **Applications** — créer les clients Windows et Android et définir leur mode de connexion au backend.
7. **Validation** — tester les conversations, la mémoire, les performances et les parcours sur chaque plateforme.

## Tests

```powershell
npm test
```

Les tests couvrent la mémoire, la personnalité, le moteur simulé et les échanges HTTP locaux. Ils ne nécessitent pas de modèle téléchargé.

## Références

- [Qwen3 dans Ollama](https://ollama.com/library/qwen3)
- [Phi-4-mini dans Ollama](https://ollama.com/library/phi4-mini)
- [Modèle de base Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)
- [Guide Ollama pour les applications](https://docs.ollama.com/quickstart)


## Mémoire et historique

Les conversations sont enregistrées dans SQLite par défaut. Les réglages permettent de désactiver l’enregistrement des prochains échanges et de supprimer l’historique. Une conversation peut être épinglée depuis la liste.

Les souvenirs peuvent être classés comme faits ou préférences et associés à un sujet. Lorsqu’un sujet existe déjà, SAM demande confirmation avant de remplacer le souvenir actif. La recherche de souvenirs utilise les mots du dernier message.

Au premier démarrage avec une ancienne base, SAM crée une copie `.bak-v0` avant la migration. Les souvenirs existants sont conservés.

La personnalité est versionnée dans `config/personality-version.txt`. Les scénarios de comparaison se trouvent dans `test/scenarios.json`. Pour comparer des modèles installés, lancer `node scripts/compare.js <modèle> [autre modèle]`.


## Voix et transfert

Dans **Réglages**, choisissez une voix française locale, la vitesse et la tonalité. La lecture automatique est facultative. Le bouton d’arrêt interrompt la lecture. Le micro arrête aussi la lecture et place la dictée dans le champ de message pour relecture avant envoi.

La dictée locale dépend du navigateur et des composants linguistiques installés. Si elle est indisponible, vous pouvez autoriser le service vocal du navigateur dans les réglages. Ce service peut transmettre l’audio en ligne. La dictée ne démarre qu’après un clic sur le micro.

Pour transférer les souvenirs, exportez un fichier depuis **Réglages**, puis importez-le dans une autre installation de SAM. Cochez **Inclure aussi les conversations** si vous souhaitez les transférer. Pour échanger les ajouts dans les deux sens, exportez ensuite depuis le second appareil et importez sur le premier.

Les conversations dont les messages divergent et les souvenirs contradictoires sont signalés comme conflits. Les données locales restent intactes dans ces cas. Les suppressions, modifications de souvenirs et changements d’épingle ne sont pas propagés automatiquement. Conservez les fichiers exportés dans un endroit privé, car ils peuvent contenir vos conversations.
