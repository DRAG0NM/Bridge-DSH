<p align="center">
  <img src="docs/images/de/banner.svg" alt="Bridge-DSH — Sichtbares Kontrollpanel und TLS-gesicherte MCP-Bridge für DeepSeek Harness" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <b>Deutsch</b>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.3.0-4D6BFE?style=flat-square&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profile" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP-Tools" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="Lizenz" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Bridge-DSH verbindet DeepSeek-Harness-Agenten über eine lokale, TLS-gepinnte Pipe mit Claude Code, Codex und anderen MCP-Clients. Eine schwebende Steuerung unten rechts in Harness legt Provider, Modell, Standard-Workspace und Berechtigungen für neue Sitzungen fest.

Entwickelt für DeepSeek Harness **0.2.2+** (`engines.dsh >=0.2.2-rc.1 <0.2.3`), unterstützt das Projekt mit einem gemeinsamen Paket sowohl das `web`- als auch das `desktop`-Profil.

> Inoffizielles Drittanbieter-Projekt ohne Verbindung zu DeepSeek, Anthropic oder OpenAI. Harness-Schnittstellen können sich zwischen Releases ändern; prüfen Sie vor Updates die Kompatibilitätshinweise.

> **Nur Archivierung:** Dauerhaftes Löschen ist in allen Plugin-Einstiegspunkten deaktiviert. `autoCleanupDays` archiviert lediglich inaktive `[MCP]`-Sitzungen mit der offiziellen Non-Stop-Option und lässt vorhandene Dateien sowie ältere Löschwarteschlangen unberührt.

## Ansicht

<p align="center">
  <img src="docs/images/toolbar.png" alt="Bridge-DSH-Steuerleiste unten rechts in DeepSeek Harness Web" width="100%">
</p>
<p align="center"><sub>Echte Ansicht in DeepSeek Harness Web 0.2.2-rc.5: Status-Badge, aktive Einschränkungen, Modell-/Provider-Umschalter, Workspace-/Berechtigungsauswahl und Archivierungsbereich.</sub></p>

## Warum eine Steuerung direkt in Harness?

- **Modell und Provider zentral sperren:** Im Einzelmodell-Modus werden Modell und Reasoning-Effort gesperrt; im Provider-Modus bleiben sie standardmäßig gesperrt, solange Overrides nicht ausdrücklich aktiviert sind.
- **Berechtigungen nur für neue Sitzungen:** Voreinstellungen (`read-only`, `workspace-write`, `danger-full-access` oder Harness-Standard) gelten ausschließlich beim Erstellen neuer `[MCP]`-Sitzungen; fortgesetzte Sitzungen behalten ihre Rechte, Freigaben bleiben einmalig.
- **Nahtlos fortsetzen nach Neustarts:** Inaktive `[MCP]`-Sitzungen, die nach einem Harness-Neustart neu geladen oder in der Web-UI geöffnet wurden, lassen sich bei passender Route und Freigaberichtlinie direkt weiterführen statt pauschal mit `CONFIG_CONFLICT` abzubrechen.
- **Nachverfolgung und Diagnose:** Aufgaben bleiben 7 Tage lokal gespeichert (`tasks.json`), senden alle 30 s Fortschrittsmeldungen, bieten mit `bridge_doctor` eine reine Lesediagnose und geben mit `release_session` eigene inaktive Handles frei.

## Schnellstart

Voraussetzungen: Node.js **22.19+**, npm, Git und DeepSeek Harness **0.2.2-rc.1 .. 0.2.2-rc.5**.

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

Installieren Sie `dist-package/` in das gewünschte Harness-Profil (`web` oder `desktop`):

```sh
# Web-Profil
dsh plugin --profile web add "/absoluter/pfad/Bridge-DSH/dist-package"

# Desktop-Profil (0.2.2+)
dsh plugin --profile desktop add "/absoluter/pfad/Bridge-DSH/dist-package"
```

Starten Sie Harness neu und registrieren Sie das stdio-Relay in Ihrem MCP-Client:

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "/absoluter/pfad/Bridge-DSH/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "/absoluter/pfad/Bridge-DSH/dist-package/bin/stdio.mjs"
```

Öffnen Sie unten rechts die **MCP**-Kapsel in Harness, aktivieren Sie die Bridge, wählen Sie einen Standard-Workspace und prüfen Sie `harness_status`, `bridge_doctor` und `list_models`.

## Bereitgestellte MCP-Tools (16)

| Gruppe | Tools | Funktion |
|---|---|---|
| Diagnose & Übersicht | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | Konfiguration prüfen, Nur-Lese-Diagnose zu Storage/Pipe/Katalog ausführen, erlaubte Modelle & Workspaces listen |
| Aufgabenausführung | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | Aufgaben synchron oder im Hintergrund starten, mit Fortschritt warten, auf die erste beendete Aufgabe warten, nach `status` filtern, `settling`/Kürzung prüfen, abbrechen |
| Sitzungszyklus | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | `owned`/`liveStatus` abfragen, eigene inaktive Handles entladen, das letzte Ergebnis einer Sitzung lesen, stapelweise archivieren/wiederherstellen (dauerhaftes Löschen immer blockiert) |

- Ein `wait_task`-Aufruf sollte `timeoutSec` von höchstens 300 Sekunden verwenden; ein Timeout bricht die Aufgabe nicht ab, warten Sie mit derselben `taskId` erneut.
- `verbose: false` liefert die kompakte Ansicht (`taskPreview` und `result.recentTools`) ohne vollständige `task` und `result.toolCalls`. `run_task`, `wait_task` und `get_task` liefern standardmäßig die vollständige Ansicht, `wait_any` und `get_session_result` die kompakte.
- Eine Anfrage, die mit `TRANSPORT` scheitert, wird nach kurzer Pause einmal wiederholt; zwei aufeinanderfolgende `TRANSPORT`-Fehler beenden die Aufgabe als `failed`.
- Das Ändern von Host-Einstellungen außerhalb der Toolbar (etwa `maxConcurrentTasks`, Standard `2`) lädt das Plugin neu und bricht die vom Plugin gehaltenen Aufgaben ab; angehängte Arbeit eines anderen Eigentümers wird als `interrupted` detachiert. Ändern Sie sie, solange keine Aufgabe aktiv ist.

## Verbindung und Berechtigungsgrenzen

1. Der MCP-Client startet `dist-package/bin/stdio.mjs` über stdio.
2. Das Relay authentifiziert sich über eine lokale Windows-Named-Pipe oder einen Unix-Socket mittels gegenseitig gepinnter TLS-1.3-Schlüssel aus `$DSH_HOME/harness-mcp-token.txt` (`tls-pinned-v3`; optionales HTTP ist standardmäßig aus).
3. Client-seitige MCP-Tool-Freigabe und Harness-Ausführungsfreigabe bleiben getrennte Ebenen: Wer `run_task` erlaubt, umgeht damit weder die Sandbox noch Harness-Einzelabfragen innerhalb der delegierten Sitzung.

## Verifizierungsstand

- **Offline-Gate (`npm run check`):** bestanden auf `0.2.2-rc.1` (TypeScript, Build, 6 Testsuiten und `scripts/verify-dist.mjs`). CI läuft auf `ubuntu-latest` und `windows-latest` (Node 22).
- **Isolierter `0.2.2-rc.5`-Web-Host:** Installation per `dsh plugin --profile web add`, Start, TLS-gepinntes stdio-Relay, 16 MCP-Tools, `harness_status`/`bridge_doctor`/`list_models`/`list_workspaces`, Web-Client-Laden sowie Rendering und Umschalten der `shell.overlay`-Steuerleiste im echten Browser ohne UI-Fehler geprüft.
- **Lokal nicht getestet:** vollständiger Modell-/Tool-Durchlauf mit echten Zugangsdaten, Klick auf das Seitenleisten-Sitzungsmenü `…`, `0.2.2+`-Desktop-Binary sowie macOS/Linux-Hosts. Details in [docs/development-plan.md](docs/development-plan.md).

## Dokumentation

- [Installation & setup (EN)](docs/installation.md) · [安装与客户端接入 (简体中文)](docs/installation.zh-CN.md)
- [Configuration & permissions (EN)](docs/configuration.md) · [配置与权限边界 (简体中文)](docs/configuration.zh-CN.md)
- [Tool reference & recovery (EN)](docs/usage.md) · [工具参考与恢复 (简体中文)](docs/usage.zh-CN.md)
- [Troubleshooting (EN)](docs/troubleshooting.md) · [故障排查 (简体中文)](docs/troubleshooting.zh-CN.md)
- [Architektur & Design (简体中文)](docs/design.md) · [Entwicklungsplan & Matrix (简体中文)](docs/development-plan.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Lizenz

[MIT](LICENSE). Drittanbieter- und Abhängigkeitslizenzen stehen in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
