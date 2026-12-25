# SAM — Smart Artificial Mind

SAM est un compagnon IA francophone. Le backend principal utilise Python et FastAPI. L’interface utilise React, TypeScript et SCSS natif. Ollama fournit les réponses de Qwen3. Le prototype Node.js reste disponible pour la transition.

## Démarrer sur Windows

Installer Python 3.12, Node.js et Ollama, puis préparer les dépendances depuis la racine du projet.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm --prefix frontend ci
npm run build
npm start
```

Ouvrir http://127.0.0.1:3000. `npm start` utilise automatiquement Python dans `.venv`; il ne dépend donc pas de la commande globale `python` de Windows. Ollama doit être démarré et disposer de `qwen3:4b-instruct-2507-q4_K_M`. Le modèle peut être téléchargé avec `ollama pull qwen3:4b-instruct-2507-q4_K_M`. Pour une démonstration sans modèle, définir `SAM_MODE=demo` dans le terminal avant le démarrage.

`SAM_MODEL` et `SAM_OLLAMA_URL` permettent de choisir le modèle et l’adresse d’Ollama. `SAM_DB` permet de choisir le fichier SQLite transitoire.

## Développement

Démarrer l’interface et FastAPI ensemble avec une seule commande.

```powershell
npm run dev
```

Ouvrir http://127.0.0.1:5173. Le serveur API tourne sur le port 8000. `Ctrl+C` arrête les deux processus.

Les routes `/api` sont relayées vers FastAPI. Le WebSocket `/api/chat/ws` reçoit le même objet JSON que `POST /api/chat` et renvoie un événement `reply` ou `error`. La réponse est actuellement envoyée en une fois.

## Données et prototype

Les souvenirs, conversations, épingles et réglages d’historique restent dans SQLite pendant la transition vers PostgreSQL en phase 4. Arrêter le prototype avant de faire utiliser la même base par FastAPI. Au premier démarrage sur une ancienne base, SAM crée une copie avant migration. Conserver une sauvegarde indépendante.

Pour vérifier une migration sur une copie sans modifier la source.

```powershell
.\.venv\Scripts\python.exe -m scripts.check_migration data/sam.sqlite
```

Le prototype reste disponible avec `npm run start:legacy`. Son interface est dans `public/` et son serveur dans `src/`. Les styles React utilisent `@use` et SCSS natif sans mixins ni TailwindCSS.

## Fonctions

La barre latérale donne accès aux conversations, aux épingles, à la recherche, aux souvenirs et aux réglages. L’historique peut être désactivé. Les souvenirs sont ajoutés explicitement, modifiables et supprimables. Les sujets permettent de repérer les contradictions.

La lecture vocale est locale, avec Qwen3-TTS ou Piper (`.\install-piper.ps1`) selon la voix choisie. Le micro prépare une dictée à relire avant envoi; le bouton d’onde démarre une conversation mains libres. « Hey SAM » est désactivé par défaut et peut être activé dans les réglages. Avec `.\install-whisper.ps1`, la transcription se fait sur ce PC (faster-whisper, processeur). Sans Whisper, SAM utilise la reconnaissance du navigateur, qui peut demander un service en ligne à autoriser explicitement. Redémarrez SAM après l’installation. Pour un autre modèle, définissez `SAM_WHISPER_MODEL` (par exemple `base`) avant l’installation et le lancement. Le transfert de données reste manuel par fichier JSON. Les modifications et suppressions ne sont pas propagées automatiquement.

Dans l’application Windows Tauri, les réglages permettent de choisir un dossier de notes ou un projet. SAM ne lit que des passages de fichiers texte pertinents pour les demandes de recherche, sans index persistant, écriture ni exécution. Il ignore les secrets connus, bases de données, dossiers protégés et liens qui sortent du dossier choisi. Les réponses citées peuvent être enregistrées dans l’historique.

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests
npm --prefix frontend test
npm --prefix frontend run build
npm run test:legacy
```

Pour inclure un échange réel avec Ollama dans les tests Python, définir `SAM_TEST_OLLAMA=1` avant de lancer pytest.

## Suite

La phase 3 concerne l’entraînement LoRA et l’évaluation. Voir [le guide d’entraînement](training/README.md). PostgreSQL et pgvector restent prévus en phase 4. La phase 5 inclut actuellement Qwen3-TTS, Piper et Whisper local; le microphone réel et WebView2 doivent encore être validés. Tauri Windows et Kotlin Android sont prévus en phase 6. Voir l’[audit des phases 2 à 5](docs/AUDIT_PHASES_2_5.md) et les rapports P2/P3.
