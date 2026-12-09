<p align="center">
  <img src="docs/images/fr/banner.svg" alt="Bridge-DSH — Panneau de contrôle visible et pont MCP TLS pour DeepSeek Harness" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <b>Français</b> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.3.0-4D6BFE?style=flat-square&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profils" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="Outils MCP" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="Licence" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Bridge-DSH connecte les agents DeepSeek Harness à Claude Code, Codex et d'autres clients MCP via un tube local authentifié par TLS, avec une barre de contrôle intégrée en bas à droite de Harness pour verrouiller le fournisseur, le modèle, l'espace de travail et les permissions des nouvelles sessions.

Conçu pour DeepSeek Harness **0.2.2+** (`engines.dsh >=0.2.2-rc.1 <0.2.3`), il fournit un seul paquet compatible avec les profils `web` et `desktop`.

> Projet tiers non affilié à DeepSeek, Anthropic ou OpenAI. Les interfaces de Harness évoluant encore, vérifiez les notes de compatibilité avant toute mise à jour.

> **Archivage uniquement :** la suppression définitive est désactivée partout dans le plugin. `autoCleanupDays` archive uniquement les sessions `[MCP]` inactives via l'option sans arrêt officielle et conserve tous les fichiers ainsi que les anciens journaux en attente.

## Aperçu

<p align="center">
  <img src="docs/images/toolbar.png" alt="Panneau de contrôle Bridge-DSH en bas à droite dans DeepSeek Harness Web" width="100%">
</p>
<p align="center"><sub>Capture réelle dans DeepSeek Harness Web 0.2.2-rc.5 : badge d'état, contraintes actives, sélecteurs modèle/fournisseur, espace de travail, permissions et archivage.</sub></p>

## Points clés

- **Modèle et fournisseur verrouillés dans l'interface :** en mode modèle unique, le modèle et l'effort de raisonnement sont fixes ; en mode fournisseur, ils restent verrouillés par défaut sauf si vous activez explicitement les surcharges.
- **Permissions isolées aux nouvelles sessions :** les préréglages (`read-only`, `workspace-write`, `danger-full-access` ou défaut Harness) ne s'appliquent qu'aux nouvelles sessions `[MCP]` ; la reprise conserve les permissions existantes et les approbations restent ponctuelles.
- **Reprise après redémarrage :** les sessions `[MCP]` inactives rechargées par Harness ou ouvertes dans l'interface Web peuvent être poursuivies lorsque la route et la politique d'approbation concordent, au lieu d'échouer systématiquement avec `CONFIG_CONFLICT`.
- **Suivi et diagnostic :** persistance locale des tâches pendant 7 jours (`tasks.json`), notifications de progression toutes les 30 s, diagnostic en lecture seule `bridge_doctor` et libération des handles inactifs via `release_session`.

## Démarrage rapide

Prérequis : Node.js **22.19+**, npm, Git et DeepSeek Harness **0.2.2-rc.1 .. 0.2.2-rc.5**.

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

Installez `dist-package/` dans le profil utilisé (`web` ou `desktop`) :

```sh
# Profil Web
dsh plugin --profile web add "/chemin/absolu/Bridge-DSH/dist-package"

# Profil Desktop (0.2.2+)
dsh plugin --profile desktop add "/chemin/absolu/Bridge-DSH/dist-package"
```

Redémarrez Harness, puis enregistrez le relais stdio dans votre client MCP :

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "/chemin/absolu/Bridge-DSH/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "/chemin/absolu/Bridge-DSH/dist-package/bin/stdio.mjs"
```

Ouvrez la pilule **MCP** en bas à droite de Harness, activez-la, choisissez un espace de travail par défaut, puis testez `harness_status`, `bridge_doctor` et `list_models` depuis votre client.

## Les 16 outils MCP exposés

| Catégorie | Outils | Rôle |
|---|---|---|
| Diagnostic & découverte | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | Inspecter la configuration, exécuter un bilan de santé en lecture seule, lister modèles et espaces autorisés |
| Exécution de tâches | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | Lancer des tâches synchrones ou en arrière-plan, attendre avec progression, attendre la première tâche terminée, filtrer par `status`, observer `settling` et la troncature, annuler |
| Cycle de session | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | Lire `owned` / `liveStatus`, libérer un handle inactif détenu par le pont, lire le dernier résultat d'une session, archiver/désarchiver par lot (la suppression définitive refuse toujours) |

- Un appel `wait_task` doit utiliser un `timeoutSec` d'au plus 300 secondes ; un dépassement n'annule pas la tâche, réattendez avec le même `taskId`.
- `verbose: false` renvoie la vue compacte (`taskPreview` et `result.recentTools`) sans le `task` complet ni `result.toolCalls`. `run_task`, `wait_task` et `get_task` renvoient la vue complète par défaut ; `wait_any` et `get_session_result` la vue compacte.
- Une requête qui échoue avec `TRANSPORT` est retentée une fois après une courte pause ; deux échecs `TRANSPORT` consécutifs terminent la tâche en `failed`.
- Modifier un réglage hôte hors barre d'outils (par exemple `maxConcurrentTasks`, par défaut `2`) recharge le plugin et annule les tâches qu'il détient ; le travail rattaché détenu par un autre composant est détaché en tant que `interrupted`. Modifiez ces réglages sans tâche active.

## Connexion et séparation des permissions

1. Le client MCP lance `dist-package/bin/stdio.mjs` via stdio.
2. Le relais s'authentifie auprès du plugin hôte sur un tube nommé Windows ou une socket Unix locale à l'aide de clés TLS 1.3 dérivées de `$DSH_HOME/harness-mcp-token.txt` (`tls-pinned-v3` ; HTTP optionnel désactivé par défaut).
3. L'autorisation d'appeler un outil MCP côté client et l'approbation d'exécution dans Harness restent deux couches distinctes : autoriser `run_task` ne contourne ni le bac à sable ni les validations Harness dans la session déléguée.

## État des vérifications

- **Porte hors ligne (`npm run check`) :** verte sur `0.2.2-rc.1` (TypeScript, build, 6 suites de tests et `scripts/verify-dist.mjs`). Exécutée en CI sur `ubuntu-latest` et `windows-latest` (Node 22).
- **Hôte Web isolé `0.2.2-rc.5` :** installation `dsh plugin --profile web add`, démarrage, relais TLS, 16 outils MCP, `harness_status` / `bridge_doctor` / `list_models` / `list_workspaces`, chargement client Web et interaction réelle avec le panneau `shell.overlay` vérifiés sans erreur.
- **Non couvert localement :** tour complet avec identifiants fournisseur réels, clic sur le menu contextuel `…` d'une session dans la barre latérale, binaire Desktop `0.2.2+` et hôtes macOS/Linux réels. Voir [docs/development-plan.md](docs/development-plan.md).

## Documentation

- [Installation & setup (EN)](docs/installation.md) · [安装与客户端接入 (简体中文)](docs/installation.zh-CN.md)
- [Configuration & permissions (EN)](docs/configuration.md) · [配置与权限边界 (简体中文)](docs/configuration.zh-CN.md)
- [Tool reference & recovery (EN)](docs/usage.md) · [工具参考与恢复 (简体中文)](docs/usage.zh-CN.md)
- [Troubleshooting (EN)](docs/troubleshooting.md) · [故障排查 (简体中文)](docs/troubleshooting.zh-CN.md)
- [Architecture & conception (简体中文)](docs/design.md) · [Plan & matrice de compatibilité (简体中文)](docs/development-plan.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Licence

[MIT](LICENSE). Voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) pour les licences tierces et dépendances.
