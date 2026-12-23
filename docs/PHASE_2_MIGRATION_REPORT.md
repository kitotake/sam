# Phase 2 — Migration FastAPI et React

## Réalisations

- Backend Python/FastAPI pour Ollama, personnalité, conversations, mémoire et transfert.
- API REST compatible avec les échanges du prototype et WebSocket de conversation.
- Interface React/TypeScript avec SCSS natif chargé par `@use`, sans TailwindCSS ni mixins.
- SQLite conservé temporairement. Le prototype Node.js reste disponible dans `src/` et `public/`.
- Sauvegarde de la base réelle dans `data/backups/` avant la migration, restauration vérifiée sur une copie. Les données personnelles restent hors du dépôt.

## Fichiers

- `backend/` contient l’application, les modules et les tests Python.
- `frontend/` contient les composants React, les styles, les tests et la configuration de compilation.
- `scripts/check_migration.py` vérifie la conservation des données sur une copie.
- `README.md`, `package.json` et `.gitignore` décrivent le nouveau démarrage et les fichiers générés.

## Vérifications exécutées

- 9 tests Python réussis, dont un échange réel Ollama/Qwen3 avec `SAM_TEST_OLLAMA=1`.
- 4 tests React réussis et compilation TypeScript/SCSS réussie.
- 16 tests du prototype Node.js réussis.
- Aperçu navigateur sur une base de test séparée, conversation et réglages affichés.
- Migration d’une copie de la sauvegarde réelle vérifiée sur les deux tables d’origine.

## Limites et suite

Une alerte de dépréciation de Starlette/AnyIO apparaît pendant les tests. La reconnaissance vocale et la lecture restent celles du navigateur. Les essais audio sur microphone réel restent à faire. Le WebSocket renvoie une réponse complète en un événement.

PostgreSQL et pgvector restent prévus en phase 4. Les applications natives restent prévues en phase 6. La phase 3 doit vérifier les données et le matériel, entraîner si possible, puis comparer le modèle spécialisé au modèle de base. Le push est réservé à la fin de P3 validée.
