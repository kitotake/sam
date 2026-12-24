# SAM pour Windows (Tauri)

La fenêtre démarre FastAPI si nécessaire, affiche l'interface React et arrête à la fermeture le serveur qu'elle a lancé.

## Prérequis

- Le projet installé comme dans le README principal (`.venv`, `npm --prefix frontend run build`) et Ollama démarré.
- Rust (https://rustup.rs) et les « Build Tools » Visual Studio avec le développement Desktop en C++.
- WebView2, déjà présent sur Windows 11.

## Lancer

```powershell
npm --prefix desktop ci
npm --prefix desktop run dev
```

`npm --prefix desktop run build` crée `desktop/src-tauri/target/release/sam-desktop.exe`.
Cet exécutable a besoin du dossier du projet : ce n'est pas un installateur autonome.
Si le dossier a été déplacé, définir `SAM_HOME` avec son chemin.

## Vérifié

Compilation, ouverture et fermeture sous Linux en mode démonstration.
Restent à vérifier sous Windows : lancement, voix et micro dans WebView2, export de fichier.
