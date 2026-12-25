# Commandes de projet

1. Créer `data/projects.json` (doubler les `\`) :

```json
{ "projects": { "sam": "D:\\NEW\\code\\sam" }, "vault": "D:\\Chemin\\vers\\Vault" }
```

2. Relancer le backend, recompiler l'interface (`npm --prefix frontend run build`).
3. Dans le chat, taper n'importe quelle commande (`/projets`) : le fichier `data/project_token.txt` est créé. Taper ensuite `/cle CONTENU_DU_FICHIER`.

| Commande | Effet |
|---|---|
| `/projets` | dossiers autorisés |
| `/projet sam où est la voix ?` | réponse avec extraits et lignes |
| `/git sam` | 8 derniers commits |
| `/etat sam` | changements depuis le dernier `/etat` |
| `/notes question` | recherche dans le Vault |
| `/ecarts sam` | fichiers cités dans les notes mais introuvables |
| `/doc sam` puis `/valider sam` | propose puis écrit `SAM/sam.md` dans le Vault |

Limites : recherche par mots, pas d'analyse des dépendances ni des liens `[[…]]`, pas de MCP. La clé protège seulement ces commandes, pas le reste de l'API. La détection des secrets est partielle.
