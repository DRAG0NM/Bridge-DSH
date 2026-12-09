<p align="center">
  <img src="docs/images/fr/banner.svg" alt="Bridge-DSH — Panneau de contrôle visible et pont MCP TLS pour DeepSeek Harness" width="100%">
</p>

<h1 align="center">Bridge-DSH</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <b>Français</b> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="npm" src="https://img.shields.io/npm/v/@drag0nm/bridge-dsh?style=flat-square&color=4D6BFE&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profils" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="Outils MCP" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="Licence" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Déléguer du travail de code depuis Antigravity, Claude Code ou Codex vers un runtime d'agent externe tourne vite court : le client change silencieusement de modèle ou de répertoire en cours d'exécution, une tâche longue se bloque sur une approbation invisible ou perd sa progression lors d'une coupure de transport, et un rechargement de l'hôte transforme les sessions actives en `CONFIG_CONFLICT`.

**Bridge-DSH** intègre un panneau de contrôle natif en bas à droite de DeepSeek Harness (Réglages, Tâches, Diagnostic) et l'expose via un tube TLS 1.3 à authentification mutuelle (`tls-pinned-v3`). Le routage des modèles, l'espace de travail par défaut et les permissions des nouvelles sessions se verrouillent à un seul endroit ; l'interface web permet de suivre la file, les approbations et les autodiagnostics en direct, d'annuler une tâche, de libérer un handle inactif et de reprendre une session après redémarrage — le tout depuis un unique `dist-package/` pour les profils `web` et `desktop` (`0.2.2+`).

## Points clés

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>Porte de contrôle en bas à droite</strong><br>
      Le mode modèle unique verrouille le modèle et l'effort de raisonnement ; le mode fournisseur autorise le choix du modèle au sein d'un même fournisseur. Les préréglages de permissions (lecture seule, écriture dans l'espace de travail, accès complet ou défaut) ne s'appliquent qu'aux nouvelles sessions <code>[MCP]</code>.
    </td>
    <td width="33%" valign="top">
      <strong>Tube TLS à authentification mutuelle</strong><br>
      <code>bin/stdio.mjs</code> communique via un tube nommé Windows ou une socket Unix locale, avec des clés dérivées de <code>$DSH_HOME/harness-mcp-token.txt</code> et épinglées des deux côtés (<code>tls-pinned-v3</code>). Le transport HTTP optionnel est désactivé par défaut.
    </td>
    <td width="33%" valign="top">
      <strong>Reprise après redémarrage et nouvel essai</strong><br>
      Les sessions <code>[MCP]</code> inactives rechargées après un redémarrage reprennent proprement lorsque la route et la politique d'approbation concordent. Un échec <code>TRANSPORT</code> isolé est retenté une fois automatiquement, et <code>tasks.json</code> est conservé 7 jours.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <strong>Planification légère et <code>wait_any</code></strong><br>
      Lancez des exécutions concurrentes avec <code>start_task</code>, récupérez la première terminée via <code>wait_any</code>, lisez le résultat avec <code>get_session_result</code> et allégez les charges utiles grâce à la vue compacte <code>verbose: false</code>.
    </td>
    <td width="33%" valign="top">
      <strong>Tâches et diagnostic en direct, archivage protégé</strong><br>
      Suivez en temps réel les tâches actives, en attente d'approbation ou interrompues, annulez une exécution ou libérez un handle inactif depuis l'interface, et lancez un autodiagnostic <code>Doctor</code> expurgé. La protection non destructive conserve tous les fichiers de session.
    </td>
    <td width="33%" valign="top">
      <strong>Un seul paquet, deux profils</strong><br>
      Conçu pour DeepSeek Harness <code>&gt;=0.2.2-rc.1 &lt;0.2.3</code>, le même <code>dist-package/</code> compilé s'installe directement dans <code>--profile web</code> comme dans <code>--profile desktop</code>.
    </td>
  </tr>
</table>

## Dans Harness : barre d'outils et architecture

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-settings.png" alt="Vue Réglages de Bridge-DSH dans DeepSeek Harness Web" width="100%">
      <br>
      <b>Réglages</b> — Au-dessus de la pastille <code>MCP</code>, verrouillez le modèle ou les surcharges de fournisseur, l'espace de travail par défaut, les permissions des nouvelles sessions et l'archivage réversible.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-tasks.png" alt="Vue Tâches de Bridge-DSH dans DeepSeek Harness Web" width="100%">
      <br>
      <b>Tâches</b> — Compteurs en direct des sessions actives, en attente d'approbation, interrompues et libérables, avec annulation et libération d'un handle inactif en un clic.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-doctor.png" alt="Vue Diagnostic de Bridge-DSH dans DeepSeek Harness Web" width="100%">
      <br>
      <b>Diagnostic</b> — Instantané de santé expurgé couvrant l'interrupteur du pont, le tube local et le jeton, la racine de stockage, le catalogue de modèles et l'état de conservation de la file.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/architecture.svg" alt="Tube TLS épinglé, porte de contrôle et reprise après redémarrage de Bridge-DSH" width="100%">
      <br>
      <b>Architecture et reprise</b> — Un relais local <code>tls-pinned-v3</code> épinglé des deux côtés alimente la porte de contrôle à trois onglets, avec reprise des sessions au redémarrage et protection par archivage uniquement.
    </td>
  </tr>
</table>

## Démarrage rapide et installation

Prérequis : Node.js **22.19+** et DeepSeek Harness **0.2.2+** (`>=0.2.2-rc.1 <0.2.3`). Installez le paquet précompilé [`@drag0nm/bridge-dsh`](https://www.npmjs.com/package/@drag0nm/bridge-dsh) dans le profil Harness que vous utilisez (`web` ou `desktop`) :

```sh
# Profil Web
dsh plugin --profile web add @drag0nm/bridge-dsh

# Profil Desktop (0.2.2+)
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

Redémarrez Harness (`dsh web` ou l'application de bureau), puis enregistrez le relais stdio installé dans votre client MCP (adaptez `~/.dsh` si vous utilisez un `DSH_HOME` personnalisé) :

```sh
# Antigravity (exemple profil Web)
agy mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Claude Code (exemple profil Web)
claude mcp add --transport stdio --scope user dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Codex (exemple profil Web)
codex mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"
```

<details>
<summary><b>Antigravity <code>mcp_config.json</code> : délai d'expiration et outils eager (facultatif)</b></summary>

`agy mcp add` n'écrit que la commande stdio ; `timeoutSeconds` et `tools.<name>.eager` s'ajoutent à la main dans `~/.gemini/config/mcp_config.json` (ou `<workspace>/.agents/mcp_config.json`) et sont conservés lors des `agy mcp disable` / `enable`. Avec la limite de 180 s par appel d'Antigravity par défaut, augmentez `timeoutSeconds` (par exemple `600`, ou `-1`) ou associez `start_task` à `wait_task(timeoutSec: 150)`.

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["/chemin/absolu/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"],
      "timeoutSeconds": 600,
      "tools": {
        "harness_status": { "eager": true },
        "bridge_doctor": { "eager": true },
        "start_task": { "eager": true },
        "wait_task": { "eager": true }
      }
    }
  }
}
```

</details>

Ouvrez la pastille **MCP** en bas à droite de Harness, vérifiez que l'interrupteur est actif, choisissez un espace de travail par défaut, puis appelez d'abord `harness_status`, `bridge_doctor` et `list_models` pour confirmer la connexion avant de lancer des tâches.

<details>
<summary><b>Compiler depuis les sources (optionnel)</b></summary>

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
dsh plugin --profile web add "/chemin/absolu/Bridge-DSH/dist-package"
```

</details>

## Les 16 outils MCP exposés

| Groupe | Outils | Rôle |
|---|---|---|
| Diagnostic et découverte (4) | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | Lire les verrous et l'état du pont, exécuter un autodiagnostic expurgé du tube, du stockage et du catalogue, lister les modèles et espaces de travail autorisés |
| Exécution de tâches (7) | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | Lancer une tâche en synchrone ou en arrière-plan, attendre avec une progression toutes les 30 s, récupérer la première tâche terminée parmi plusieurs identifiants, filtrer par `status`, observer `settling` et la troncature, annuler une exécution active |
| Cycle de vie des sessions (5) | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | Lire les indicateurs `owned` / `liveStatus`, libérer un handle inactif détenu par le pont, obtenir le dernier résultat d'une session, archiver ou désarchiver par lot (`delete_session` prévisualise et protège les fichiers en refusant toute suppression définitive) |

<details>
<summary><b>Référence des outils et comportement à l'exécution</b></summary>

- **Diagnostic et découverte :** `harness_status` renvoie l'état de l'interrupteur, le mode modèle/fournisseur, les réglages d'approbation et de permission, la configuration d'archivage et les erreurs de démarrage ou de stockage. `bridge_doctor` effectue des contrôles en lecture seule sur la racine de stockage, le tube, le point de terminaison et le jeton, les sessions, les modèles, les services et les enregistrements en attente de suppression, sans jamais afficher de secret. `list_models` liste les fournisseurs et modèles autorisés sous le verrou actif ; `list_workspaces` liste les espaces de travail Harness et signale celui par défaut.
- **Exécution de tâches et vues compactes :** `run_task` bloque jusqu'à la fin, `start_task` rend la main immédiatement. `wait_task` accepte `timeoutSec`, à garder sous le délai d'expiration par appel de votre client (par exemple `150` avec la limite par défaut de `180 s`, et généralement `<= 300` ; un dépassement n'annule jamais la tâche et renvoie `nextAction: "wait_task"` tant qu'elle est active). `wait_any` accepte `timeoutSec` selon la même règle et revient dès que l'un des `taskIds[]` se termine, les autres continuant. `get_task` lit l'état courant sans bloquer, `list_tasks` filtre par `activeOnly` / `status[]` / `limit` et expose `settling`, `cancel_task` demande l'annulation. Avec `verbose: false`, la réponse contient `taskPreview` et `result.recentTools` au lieu de `task` et `result.toolCalls` complets (`run_task`, `wait_task` et `get_task` valent `true` par défaut ; `wait_any` et `get_session_result` valent `false`).
- **Cycle de vie des sessions :** `list_sessions` indique `owned`, `live` et `liveStatus` par espace de travail. `release_session` libère un handle inactif détenu par le pont et laisse les fichiers de session intacts. `get_session_result` renvoie le dernier résumé de tâche, l'état en direct ou le statut `disk-only`. `manage_sessions` prévisualise puis exécute des archivages et désarchivages réversibles ; `delete_session` protège les fichiers de session et refuse toujours la suppression définitive (`PERMANENT_DELETE_UNSUPPORTED`).
- **Transport et couches d'approbation :** un échec `TRANSPORT` unique est retenté une fois automatiquement après un court délai (`transportRetries: 1`) ; deux échecs consécutifs marquent la tâche `failed`. L'approbation des outils MCP côté client et l'approbation d'exécution Harness restent deux couches distinctes : autoriser `run_task` ne contourne jamais le bac à sable ni les validations Harness. Modifier un réglage hôte hors barre d'outils (par exemple `maxConcurrentTasks`, `2` par défaut) recharge le plugin et annule les tâches qu'il détient tout en détachant le travail non détenu en `interrupted`.

</details>

## Configuration et documentation

- [Installation et configuration du client (EN)](docs/installation.md) · [安装与客户端接入 (简中)](docs/installation.zh-CN.md)
- [Configuration, verrouillage des modèles et permissions (EN)](docs/configuration.md) · [配置与权限边界 (简中)](docs/configuration.zh-CN.md)
- [Référence des outils, propriété des sessions et récupération (EN)](docs/usage.md) · [工具参考与恢复 (简中)](docs/usage.zh-CN.md)
- [Dépannage et limites de maintenance (EN)](docs/troubleshooting.md) · [故障排查 (简中)](docs/troubleshooting.zh-CN.md)
- [Architecture et conception (简中)](docs/design.md) · [Plan de développement et matrice de compatibilité (简中)](docs/development-plan.md)
- [Contributing (EN)](CONTRIBUTING.md) · [Guide de contribution (简中)](CONTRIBUTING.zh-CN.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Les archives de validation de la base bureau 0.2.x restent en chinois : [audit-2026-10-17](docs/audit-2026-10-17.md), [desktop-2026-10-18](docs/desktop-2026-10-18.md), [ui-permissions-2026-10-18](docs/ui-permissions-2026-10-18.md) et [recheck-0.2.4](docs/recheck-0.2.4.md).

## Licence

[MIT](LICENSE). Voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) pour les licences tierces et des dépendances embarquées.

## Autres projets de DRAG0NM

- [Pare-DSH](https://github.com/DRAG0NM/Pare-DSH) — Plugin DeepSeek Harness qui intègre à DSH l'enquête disque IA en lecture seule de Pare et son nettoyage par quarantaine réversible soumis à approbation.
- [Protean-DSH](https://github.com/DRAG0NM/Protean-DSH) — La conception de circuits comme données : schéma, netlist et moteur ERC réunis pour offrir aux agents DeepSeek Harness un flux EDA natif.
- [Matlab-DSH](https://github.com/DRAG0NM/Matlab-DSH) — Exécuter MATLAB / GNU Octave en local depuis DeepSeek Harness, ou piloter une session MATLAB Online déjà connectée.
- [astro-theme-interleaf](https://github.com/DRAG0NM/astro-theme-interleaf) — Thème de blog Astro multilingue pensé pour une lecture calme, une typographie soignée et une esthétique japonaise discrète.
- [Pare](https://github.com/DRAG0NM/Pare) — Enquêteur disque IA autonome pour Windows, en version bureau et CLI, avec des plans de nettoyage révisables et une quarantaine réversible.
- [heartwork](https://github.com/DRAG0NM/heartwork) — Canevas de santé local-first mesuré à votre propre référence, avec un coach IA conditionné par les preuves.
- [SiteMind](https://github.com/DRAG0NM/SiteMind) — Multi-agent cognitif pour les actifs immobiliers qui transforme manuels, procédures, tarifs et bons de travail en décisions traçables.
