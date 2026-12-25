# Audit SAM — Project Intelligence et Obsidian

Date : 25/12/2026. Source : `github.com/kitotake/sam`, branche `main`, commit `1c8d1d0`.
La copie locale `D:\NEW\code\sam` et le Vault Obsidian **n’ont pas été consultés** (voir §10).

Statuts : **[Vérifié]** code lu ou commande exécutée · **[À vérifier]** indice non confirmé · **[Inconnu]** aucune source.

## 1. Résumé

- SAM est un assistant de conversation local avec mémoire manuelle et voix. **[Vérifié]**
- Aucun accès aux dossiers, à Git, à Obsidian ni à MCP dans `backend/`, `frontend/src`, `src/` et `desktop/`. **[Vérifié, lecture et recherche de mots-clés]**
- La recherche existante (`frontend/src/Search.tsx`) porte uniquement sur les conversations et les souvenirs. **[Vérifié]**
- La fenêtre Tauri est présente (`desktop/src-tauri`) ; sa compilation n’a pas été testée ici.
- Recommandation : accès direct en lecture seule d’abord, MCP ensuite.

## 2. Architecture réelle

| Couche | Fichiers | Constat [Vérifié] |
|---|---|---|
| API | `backend/app.py` | REST et WebSocket `/api/chat/ws`, réponse envoyée en une fois |
| IA | `backend/model.py` | Ollama, `qwen3:4b-instruct-2507-q4_K_M`, `num_ctx` 4096, délai 180 s, pas d’appel d’outils |
| Contexte | `backend/personality.py` | budget d’entrée de 9 000 caractères, dont 3 000 au plus pour les souvenirs |
| Données | `backend/store.py` | SQLite : `memories`, `conversations`, `messages`, `settings` |
| Sécurité HTTP | `backend/security.py` | contrôle `Host` et `Origin` |
| Voix | `voice.py`, `qwen_tts_worker.py`, `piper_voice.py`, `whisper_stt.py` | TTS et transcription locaux |
| Interface | `frontend/src` | React 19, TypeScript, SCSS |
| Bureau | `desktop/src-tauri/src/main.rs` | lance FastAPI sur le port 3000 puis l’affiche |
| Hérité | `src/`, `public/` | ancien prototype Node.js |

## 3. Fonctionnalités

| Fonction | État |
|---|---|
| Conversation, historique, épingles | Implémenté, couvert par des tests |
| Souvenirs explicites, conflits par sujet | Implémenté, couvert par des tests |
| Recherche des souvenirs | Partiel : recoupement de mots ; renvoie jusqu’à 30 souvenirs actifs même sans mot commun (`store.py:99`) |
| Export et import JSON | Implémenté |
| Qwen3-TTS, Piper, Whisper | Implémenté ; micro, haut-parleurs et GPU **[À vérifier]** |
| Fenêtre Tauri | Présente ; fonctionnement sous Windows **[À vérifier]** |
| Réponse en continu (streaming) | Absent |
| Lecture de projets, Git, Obsidian, MCP | Absent |
| Citations fichier/ligne, comparaison entre analyses | Absent |

## 4. Vérifications exécutées

Sur une copie jetable, sous Linux, Python 3.12.3, Node 22.24.0.

| Commande | Résultat |
|---|---|
| `python -m pytest backend/tests -q` | 27 réussis, 1 ignoré (Ollama réel), 1 avertissement de dépréciation |
| `npm --prefix frontend test` | 11 réussis (messages jsdom sur canvas) |
| `npm --prefix frontend run build` | réussi |
| `npm run test:legacy` | 0 échec |
| `npm --prefix frontend audit` | 5 vulnérabilités (1 modérée, 2 hautes, 2 critiques) |
| `npm --prefix frontend audit --omit=dev` | 0 vulnérabilité : celles ci-dessus touchent l’outillage de développement |
| `GET /api/transfer` sans `Origin` (mode démo) | 200 |
| Même requête avec `Origin` ou `Host` étranger | 403 |
| `GET /docs` | 200 (documentation FastAPI exposée en local) |

Non testés : Ollama réel, voix réelle, micro, Tauri, audit des dépendances Python et Rust.

## 5. Problèmes et risques

| Priorité | Constat | Conséquence / action |
|---|---|---|
| Bloquant avant l’accès aux fichiers | Aucune authentification : tout programme local peut appeler l’API, exports compris | Ajouter un jeton de session avant d’exposer des fichiers |
| Élevée | Contexte très petit (4 096 tokens) | Impossible d’envoyer un projet entier : il faut chercher puis envoyer de courts extraits |
| Élevée | Le modèle 4B peut citer ou déduire à tort | Les chemins et lignes des citations doivent être ajoutés par le code, pas rédigés par le modèle |
| Moyenne | L’historique est fourni par le client, rôles `assistant` compris | Ne jamais en tirer une autorisation |
| Moyenne | Des extraits de fichiers pourraient finir dans SQLite et dans l’export | Décider s’ils sont conservés ; par défaut, ne garder que les références |
| Faible | `csp: null` dans `tauri.conf.json` | À durcir |
| Faible | `.gitignore` exclut `.env` mais pas `.env.*` | À compléter |
| Documentation | `README.md` place Tauri en phase 6 alors que `desktop/` existe | À corriger |
| Documentation | `RAPPORT_PROJET.md` juge des textes Whisper obsolètes ; `README.md` et `SettingsView.tsx` mentionnent désormais Whisper | Rapport probablement périmé |

## 6. Obsidian : comparaison

| | Accès direct au Vault | Serveur MCP Obsidian | Hybride |
|---|---|---|---|
| Avantages | Markdown simple, hors ligne, Obsidian fermé possible, contrôle total des chemins | Outils standardisés, autres clients possibles | Lecture maîtrisée, extensions plus tard |
| Limites | Liens `[[…]]`, alias et métadonnées à interpréter soi-même | Serveur tiers à choisir ; certains exigent Obsidian ouvert et un plugin **[À vérifier]** ; client MCP à écrire | Deux chemins d’accès à sécuriser |
| Risques | Conflit d’écriture avec Obsidian ou la synchronisation | Code tiers, droits trop larges, clé à protéger | Permissions incohérentes |

**Recommandation :** accès direct maintenant ; MCP seulement quand un besoin précis le justifie, avec les mêmes règles de permission côté backend.

## 7. Architecture recommandée

Rester dans `backend/` (pas de second serveur). Noms proposés, rien n’est créé :

| Module demandé | Proposition | Existant réutilisé |
|---|---|---|
| (socle) | `backend/projects/access.py` : point unique d’accès aux fichiers | `SamError`, `LocalOnly` |
| Project Scanner + Analyzer | `scanner.py` : arborescence, manifestes, symboles | aucun |
| Git Analyzer | `git.py` : commandes fixes en lecture | aucun |
| Obsidian Connector | `obsidian.py` | `access.py` |
| Knowledge Search | `search.py` : SQLite FTS5 (disponibilité **[À vérifier]** sur le PC) | SQLite ; `Search.tsx` pour l’interface |
| Project Memory | tables dédiées, séparées des `memories` personnelles | `store.py`, migrations `user_version` |
| Documentation Sync | `docsync.py` : différences proposées, puis validation | aucun |

Flux : question → recherche locale → extraits bornés → modèle → réponse avec sources ajoutées par le backend.

### Règles de sécurité

- Liste de dossiers autorisés tenue côté backend ; lecture seule par défaut.
- Résoudre le chemin réel puis vérifier qu’il reste sous la racine (`..`, liens symboliques, jonctions Windows, chemins UNC, noms courts, flux NTFS `:`).
- Exclure `.env*`, clés, certificats, bases, `.git/`, `node_modules/`, environnements virtuels ; détecter aussi les secrets dans le contenu.
- Git : arguments fixes, sans shell, hooks, fsmonitor, diff externe ni textconv. Un dépôt non fiable peut exécuter du code via sa configuration.
- Aucune exécution de fichier. Le texte des fichiers est une donnée non fiable.
- Écriture (phase ultérieure) : aperçu du diff, accord explicite, contrôle que la note n’a pas changé depuis l’aperçu, sauvegarde.

## 8. Plan progressif

| Étape | Contenu | Critère de sortie |
|---|---|---|
| 0 | Comparer la copie locale au commit audité | Écarts connus |
| 1 | Jeton, dossiers autorisés, `access.py` | Tests de contournement verts |
| 2 | Scanner, recherche, citations | Chaque citation pointe vers la bonne ligne |
| 3 | Git et instantanés (commit, empreintes) | Comparaison entre deux analyses |
| 4 | Vault en lecture, liens notes ↔ projets | Recherche dans les notes |
| 5 | Écarts code/notes, puis écriture validée | Aucune écriture sans accord |
| 6 | MCP, si besoin | Permissions par outil |

## 9. Tests nécessaires

- Chemins : `..`, absolus, UNC, symlink et jonction sortants, casse Windows, fichier remplacé pendant la lecture.
- Secrets : fichiers exclus, clé placée dans un fichier ordinaire.
- Limites : gros fichiers, binaires, encodages non UTF-8, très grands dépôts.
- Injection : note demandant d’ignorer les règles ou de lire `.env`.
- Citations : ligne exacte, fichier modifié depuis l’indexation marqué « à vérifier ».
- API : appel sans jeton refusé, HTTP et WebSocket.
- Écriture : conflit avec une note modifiée, annulation, restauration.

## 10. Audit local complémentaire (commandes exactes)

PowerShell. Ces commandes n’installent ni ne suppriment rien. `npm ci` est volontairement absent car il efface `node_modules`. Les tests peuvent créer des caches. **Aucune n’a été exécutée sur votre PC.**

```powershell
Set-Location D:\NEW\code\sam
git rev-parse --short HEAD
git status --short --branch
git fetch --dry-run
git log --oneline -15
git diff --stat
git diff --stat 1c8d1d0
git ls-files --others --exclude-standard
git ls-files | Select-String -Pattern '\.env|\.sqlite|\.pem|\.key'

$env:PYTHONDONTWRITEBYTECODE = '1'
.\.venv\Scripts\python.exe --version
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest backend/tests -q -p no:cacheprovider
.\.venv\Scripts\python.exe -c "import sqlite3; sqlite3.connect(':memory:').execute('create virtual table t using fts5(x)'); print('FTS5 OK')"

npm --prefix frontend test
npm --prefix frontend audit
npm run test:legacy
ollama list
```

## 11. Format du rapport final (après l’audit local)

1. Commit local, branche et fichiers non suivis.
2. Écarts avec `1c8d1d0` : fichier, nature, impact sur ce document.
3. Commandes réellement exécutées : commande, code de sortie, résultat.
4. Constats : statut, preuve (`fichier:ligne`), priorité, action proposée.
5. Non vérifié, avec la raison.
6. Décisions à prendre.

## 12. Décisions qui nécessitent votre accord

1. Quels dossiers de projets autoriser, et où se trouve le Vault ?
2. Accès direct d’abord, MCP plus tard : d’accord ?
3. Les extraits de code peuvent-ils être conservés dans SQLite ?
4. SAM pourra-t-il un jour écrire dans le Vault, après validation ? Dans le code ?
5. Garder le modèle 4B, ou en comparer un autre sur votre GPU ?

**Aucune implémentation ne commence avant votre accord.**
