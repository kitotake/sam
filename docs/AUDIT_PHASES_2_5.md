# Audit des phases 2 à 5

## Synthèse

| Phase | État | Conclusion |
| --- | --- | --- |
| P2 — FastAPI et React | Conforme sur le dépôt | Le prototype Node reste présent, le backend est FastAPI, le frontend est React/TypeScript/SCSS et les migrations SQLite ont des sauvegardes. |
| P3 — Entraînement | Essai exécuté, non validé pour production | L’entraînement QLoRA et une comparaison ont été réalisés. Le rapport documente des régressions; l’adaptateur n’est pas activé par défaut. |
| P4 — PostgreSQL | Non commencée | SQLite reste le stockage actif; PostgreSQL/pgvector sont encore annoncés comme travaux futurs. |
| P5 — Voix | Partielle, matériel réel à valider | Qwen3-TTS et la conversation vocale sont intégrés. La reconnaissance dépend de l’API vocale du navigateur; aucun essai micro/Windows n’est consigné. |

## P2 — Migration FastAPI et React

Les éléments demandés sont présents : `backend/` fournit FastAPI, `frontend/` utilise React et TypeScript, les styles sont en SCSS avec `@use`, et les répertoires `src/` et `public/` du prototype Node sont conservés. Le stockage de l’application reste SQLite. `backend/store.py` crée une sauvegarde avant migration d’un ancien schéma; `scripts/check_migration.py` valide une copie.

Vérifications actuelles : 25 tests backend réussis, 1 test Ollama réel ignoré; 10 tests frontend réussis; 16 tests du prototype Node réussis; compilation frontend réussie. Le script `test:legacy` cible maintenant uniquement `test/*.test.js`, afin que Node ne tente pas de charger les tests TypeScript réservés à Vitest. Les seules alertes restantes sont une dépréciation Starlette/AnyIO et un message de canvas non implémenté par jsdom pendant les tests d’interface.

**Conclusion :** P2 correspond à l’architecture demandée dans les fichiers suivis. La sauvegarde et la restauration des données de l’utilisateur restent des opérations à faire sur sa base réelle au moment d’une migration.

## P3 — Entraînement QLoRA

Le rapport `docs/PHASE_3_TRAINING_REPORT.md` décrit un entraînement de 28 étapes sur 55 exemples, une validation sur 14 exemples et une comparaison sur 16 demandes. Il relève plusieurs erreurs de l’adaptateur, dont des faits inventés et une réponse contraire à la consigne.

**Conclusion :** l’essai a été exécuté, mais les résultats ne justifient pas de remplacer le modèle de base. Le rapport précise que l’adaptateur est conservé localement et n’est pas activé par défaut.

## P4 — PostgreSQL et pgvector

Le code utilise toujours SQLite (`backend/store.py`). Le dépôt ne contient pas de couche PostgreSQL ni de dépendance pgvector. Le README présente encore P4 comme une phase future.

**Conclusion :** P4 n’est pas commencée. La migration doit garder la sauvegarde indépendante et vérifier une restauration avant de basculer les données.

## P5 — Voix

Qwen3-TTS produit la lecture locale via `backend/voice.py` et `backend/qwen_tts_worker.py`. La dictée et le mode « Hey SAM » s’appuient sur `SpeechRecognition`/`webkitSpeechRecognition` du navigateur. Le mode réveil est désactivé au démarrage; lorsqu’il est activé, il écoute sur la page Conversations. La reconnaissance locale dépend du support navigateur; la reconnaissance en ligne requiert l’option dédiée.

Les tests vérifient le découpage du texte, l’analyse du mot d’activation et le flux simulé de conversation. Ils ne valident pas l’accès au microphone, la sortie audio réelle, les permissions Windows ni le support de `SpeechRecognition` dans WebView2/Tauri.

Lors du diagnostic du silence, l’API `/api/speech` a renvoyé un WAV valide de 24 kHz mono en 14 à 15 secondes. Le signal mesuré avait un pic de 0,231 et un niveau RMS de 0,0341. Le chemin frontend applique maintenant un gain de sortie de 2 et le bouton d’exemple affiche « Génération ou lecture en cours… » pendant l’attente, empêchant les clics répétés. La taille des morceaux de lecture est limitée à 120 caractères pour commencer plus tôt sur les réponses longues. Une mesure supplémentaire a pris 7,5 secondes pour « Oui » et 18,8 secondes pour « Bonjour, je suis SAM. ». Le modèle CustomVoice installé ne fournit pas de vrai flux audio dans sa méthode de génération; les phrases courtes gardent donc un délai notable. L’audibilité sur les haut-parleurs doit encore être confirmée sur l’appareil.

**Conclusion :** P5 est partielle. Avant de la déclarer terminée, vérifier sur Windows et Chrome : permission micro, détection de « Hey SAM », réponse parlée, arrêt, et comportement hors ligne. Si WebView2 ne fournit pas la reconnaissance locale, il faudra choisir un moteur compatible ou documenter le service en ligne autorisé.

## État Ollama lors de l’audit

Après démarrage du serveur Ollama, `/api/tags` répond sur `127.0.0.1:11434` et liste `qwen3:4b-instruct-2507-q4_K_M`. Le backend SAM sur le port 3000 renvoie `ready: true` et `Modèle local prêt`. `SAM_OLLAMA_URL` est vide, donc l’adresse par défaut est utilisée; aucune variable proxy n’a été trouvée.
