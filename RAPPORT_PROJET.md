# Rapport de revue du projet SAM

## Résumé

Whisper est installé localement avec `faster-whisper 1.2.1`, `av 15.1.0` et le modèle `small` (environ 484 Mo). Le modèle se charge sur le processeur en mode `int8` et reste dans `data/whisper/small`.

Les suites Python et TypeScript passent, la compilation de l’interface passe et les tests de l’ancien prototype passent. Un essai réel du modèle sur un WAV silencieux a aussi confirmé le chargement et le décodage audio. Cela ne valide pas encore la précision de la transcription française ni le comportement avec le vrai micro dans WebView2.

## Fonctionnement actuel

### Application utilisée

- `desktop/src-tauri/src/main.rs` démarre le serveur FastAPI sur `127.0.0.1:3000` s’il n’est pas déjà actif, puis ouvre l’interface dans Tauri.
- `backend/app.py` expose les routes de conversation, mémoire, historique, transfert, transcription et synthèse vocale.
- `frontend/src` contient l’interface React/TypeScript. En développement, Vite relaie `/api` vers FastAPI.
- `src/` et `public/` contiennent encore l’ancien prototype Node.js. Ses tests sont toujours exécutables séparément.

### Conversation et données

1. L’interface envoie les messages à `/api/chat`.
2. `backend/personality.py` assemble la personnalité, les souvenirs pertinents et les derniers messages.
3. `backend/model.py` transmet ce contexte à Ollama, avec `qwen3:4b-instruct-2507-q4_K_M` par défaut.
4. `backend/store.py` conserve les souvenirs, réglages et conversations dans SQLite. L’historique peut être désactivé pour les prochains échanges. Les transferts entre appareils se font par fichier JSON.

La mémoire ne s’ajoute pas automatiquement : l’utilisateur choisit les souvenirs. Au premier démarrage sur une ancienne base, le backend crée une copie avant migration. Le README demande de ne pas faire tourner l’ancien prototype sur la même base pendant cette migration.

### Micro et voix

- Avec Whisper installé, `frontend/src/recorder.ts` demande l’accès au micro, enregistre une phrase et s’arrête après environ 1,2 seconde de silence. Sans parole détectée, il arrête après 8 secondes; un enregistrement est limité à 30 secondes.
- `frontend/src/useVoice.ts` envoie l’audio à `/api/transcribe`. `backend/whisper_stt.py` charge le modèle à la première demande et transcrit en français sur CPU. Les données audio restent dans le service local.
- Si l’interface ne détecte pas Whisper au démarrage, elle retombe sur la reconnaissance vocale du navigateur. Après installation ou changement du modèle, il faut redémarrer SAM ou recharger l’interface.
- Pour la lecture, `/api/speech` utilise Qwen3-TTS pour ses voix habituelles ou Piper lorsque la voix `piper` est choisie. Qwen tourne dans un processus de travail séparé; Piper utilise le processeur.

## Vérifications faites

| Vérification | Résultat |
| --- | --- |
| Installation de `faster-whisper==1.2.1` et `av==15.1.0` | Réussie |
| Téléchargement de Whisper `small` | Réussi; `model.bin` fait 483 546 902 octets |
| Chargement et décodage par le vrai modèle sur un WAV silencieux | Réussi; texte vide attendu, environ 2,7 s au premier appel |
| `pytest backend/tests` | 27 réussis, 1 ignoré; 1 avertissement de dépréciation Starlette |
| `npm --prefix frontend test` | 11 réussis |
| `npm --prefix frontend run build` | Réussi |
| `npm run test:legacy` | 16 réussis |
| `git diff --check` | Aucun problème d’espacement détecté |

Le test Whisper HTTP remplace le moteur par un faux moteur. Il vérifie la réponse, le type audio, la limite de 5 Mo et le refus d’une origine externe; le test n’évalue pas une phrase parlée.

## Points relevés

### Documentation devenue inexacte

Le `README.md` et le texte de la section Voix dans `frontend/src/SettingsView.tsx` disent encore que la reconnaissance dépend du navigateur et décrivent Whisper comme un travail futur. Avec Whisper installé, c’est maintenant le backend local qui transcrit. Ces textes doivent être actualisés pour éviter de donner de mauvaises indications.

### Essai micro et qualité encore nécessaires

La capture audio et la détection du silence sont couvertes par du code frontend, mais les tests automatisés actuels ne couvrent pas le vrai micro ni les différences de codecs de WebView2. L’essai silencieux confirme le chargement du modèle, pas la qualité du français. La vitesse avec une vraie phrase, le bruit ambiant et la justesse des mots restent à mesurer sur le PC.

### Réglage du modèle

Le service lit `SAM_WHISPER_MODEL` pour choisir un sous-dossier, tandis que `install-whisper.ps1` installe toujours `small`. Le fonctionnement par défaut est cohérent. Si la variable est changée, le script d’installation ne prépare pas automatiquement le nouveau modèle.

## Bilan

Le chemin d’installation et les contrôles automatisés sont opérationnels. Le modèle Whisper local se charge et traite un fichier audio; il reste à vérifier une phrase française prononcée dans SAM. Le principal décalage trouvé dans le code livré concerne les textes d’aide encore écrits pour l’ancienne reconnaissance du navigateur.
