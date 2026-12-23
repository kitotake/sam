# Phase 3 — Essai QLoRA et comparaison

## Résultat

L’entraînement QLoRA de Qwen3-4B-Instruct-2507 a été exécuté localement sur la NVIDIA GTX 1660 Super 6 Go. Un adaptateur LoRA a été produit après un passage complet sur les 55 exemples d’entraînement. Les 14 exemples de validation ont été évalués pendant le passage. Les 16 demandes du jeu réservé ont ensuite été exécutées sur le modèle de base et sur l’adaptateur, avec le même prompt, la même quantification 4 bits et le décodage déterministe.

Le matériel a nécessité un micro-lot de 1 avec accumulation de gradient sur 2 micro-lots. Le premier réglage, avec un lot de 2, avançait trop lentement. Cette tentative a été arrêtée après 11 étapes sans produire de checkpoint. Le réglage final a terminé les 28 étapes en 7 min 56 s, validation incluse.

## Mesures

| Mesure | Résultat |
| --- | ---: |
| Entraînement | 55 exemples, 1 epoch, 28 étapes |
| Validation | 14 exemples |
| Test réservé | 16 demandes |
| Perte finale d’entraînement | 1,9735 |
| Perte de validation | 1,3500 |
| Temps d’entraînement et validation | 476,2 s |
| Pic mémoire CUDA rapporté par PyTorch | 4 602 Mio |
| Temps moyen de génération, base | 16,99 s par demande |
| Temps moyen de génération, adaptateur | 8,57 s par demande |
| Longueur moyenne, base / adaptateur | 119,9 / 46 tokens |

Le gain de temps vient surtout des réponses plus courtes. Ces métriques ne mesurent pas la justesse.

## Relecture des réponses

L’adaptateur respecte mieux certaines contraintes de forme, comme répondre en une phrase ou donner exactement deux titres. La relecture a aussi révélé des régressions importantes :

- À la question sur le prénom du chat, l’adaptateur affirme que l’utilisateur a dit avoir un chat, alors que le jeu précise le contraire.
- À la demande d’un indice sans résultat pour `15 ÷ 5`, il donne directement la réponse.
- Sur l’histoire du renard et du phare, il répète plusieurs fois la même séquence jusqu’à la limite de génération.
- À propos des nouvelles en temps réel, il prétend pouvoir les fournir.
- La réponse sur la différence entre mémoire et apprentissage confond le stockage avec les données d’entraînement.

Le modèle de base répond correctement à ces cas sensibles. La baisse de perte ne correspond donc pas à une amélioration fiable des réponses. L’adaptateur est un essai technique, pas un modèle à activer par défaut. Il reste dans le dossier local ignoré par Git. SAM conserve le modèle de base.

## Fichiers et reproductibilité

- `training/train.py` charge le jeu d’entraînement et de validation, puis optimise les modules LoRA en QLoRA 4 bits.
- `training/download_base.py` télécharge les fichiers publics du modèle de base.
- `training/evaluate_adapter.py` enregistre progressivement les réponses, durées et longueurs dans `training/output/comparison.json`.
- `training/system-prompt.txt` définit le prompt identique utilisé à l’entraînement et à la comparaison.
- `training/output/` contient localement le modèle et l’adaptateur. Ce dossier est ignoré par Git.

Commandes exécutées depuis la racine du dépôt :

```powershell
python training/download_base.py
python training/train.py --epochs 1 --max-length 256 --batch-size 1 --gradient-accumulation-steps 2 --model training/output/qwen3-base --output training/output/sam-lora
python training/evaluate_adapter.py --adapter training/output/sam-lora --output training/output/comparison.json
```

## Limites

Le jeu d’entraînement est petit et l’évaluation est une relecture qualitative de 16 demandes. Ces résultats ne prouvent pas la qualité générale de SAM et ne justifient pas de déployer l’adaptateur. Il faudra enrichir les exemples, définir des critères de qualité plus complets et relancer l’évaluation avant toute utilisation conversationnelle.
