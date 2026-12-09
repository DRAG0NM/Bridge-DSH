<p align="center">
  <img src="docs/images/de/banner.svg" alt="Bridge-DSH — Sichtbares Kontrollpanel und TLS-gesicherte MCP-Bridge für DeepSeek Harness" width="100%">
</p>

<h1 align="center">Bridge-DSH</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.fr.md">Français</a> · <b>Deutsch</b>
</p>

<p align="center">
  <img alt="npm" src="https://img.shields.io/npm/v/@drag0nm/bridge-dsh?style=flat-square&color=4D6BFE&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profile" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP-Tools" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="Lizenz" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Wer Codearbeit von Antigravity, Claude Code oder Codex an eine externe Agenten-Laufzeit delegiert, stößt schnell auf drei Ausfälle: Der Client wechselt mitten im Lauf stillschweigend das Modell oder das Arbeitsverzeichnis, lange Aufgaben hängen an unsichtbaren Freigaben fest oder verlieren bei einem Transportaussetzer ihren Fortschritt, und ein Neuladen des Hosts macht aktive Sitzungen zu `CONFIG_CONFLICT`.

**Bridge-DSH** bettet ein natives Kontrollpanel (Einstellungen, Aufgaben, Diagnose) direkt unten rechts in DeepSeek Harness ein und stellt es über eine lokal gegenseitig gepinnte TLS-1.3-Pipe (`tls-pinned-v3`) bereit. Modellrouting, Standard-Workspace und Berechtigungen für neue Sitzungen werden an einer Stelle gesperrt; im Browser lassen sich Warteschlange, Freigabestatus und Selbstdiagnose live prüfen, Aufgaben abbrechen, inaktive Handles freigeben und Sitzungen über Neustarts hinweg fortsetzen — alles aus einem einzigen `dist-package/` für die Profile `web` und `desktop` (`0.2.2+`).

## Kernfunktionen

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>Kontrolltor unten rechts</strong><br>
      Der Einzelmodell-Modus sperrt Modell und Reasoning-Effort, der Provider-Modus erlaubt die Modellwahl innerhalb eines Providers. Berechtigungs-Presets (nur lesen, Workspace-Schreiben, voller Zugriff oder Standard) gelten nur für neu erstellte <code>[MCP]</code>-Sitzungen.
    </td>
    <td width="33%" valign="top">
      <strong>TLS-Pipe mit gegenseitiger Authentifizierung</strong><br>
      <code>bin/stdio.mjs</code> kommuniziert über eine benannte Windows-Pipe oder einen Unix-Socket und leitet beidseitig gepinnte Schlüssel aus <code>$DSH_HOME/harness-mcp-token.txt</code> ab (<code>tls-pinned-v3</code>). Optionales HTTP bleibt standardmäßig aus.
    </td>
    <td width="33%" valign="top">
      <strong>Fortsetzen nach Neustart und Wiederholung</strong><br>
      Inaktive <code>[MCP]</code>-Sitzungen, die nach einem Neustart neu geladen werden, laufen sauber weiter, sofern Route und Freigaberichtlinie übereinstimmen. Ein einzelner <code>TRANSPORT</code>-Fehler wird automatisch einmal wiederholt, und <code>tasks.json</code> bleibt 7 Tage erhalten.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <strong>Schlanke Planung und <code>wait_any</code></strong><br>
      Mit <code>start_task</code> mehrere Läufe parallel starten, mit <code>wait_any</code> den ersten fertigen abholen, mit <code>get_session_result</code> das Ergebnis lesen und Nutzlasten über die kompakte Ansicht <code>verbose: false</code> verkleinern.
    </td>
    <td width="33%" valign="top">
      <strong>Live-Aufgaben, Diagnose und Archivschutz</strong><br>
      Aktive, auf Freigabe wartende und unterbrochene Aufgaben in Echtzeit verfolgen, Läufe abbrechen oder inaktive Handles in der Oberfläche freigeben und eine maskierte <code>Diagnose</code> ausführen. Der nicht destruktive Archivschutz erhält alle Sitzungsdateien.
    </td>
    <td width="33%" valign="top">
      <strong>Ein Paket, beide Profile</strong><br>
      Gebaut für DeepSeek Harness <code>&gt;=0.2.2-rc.1 &lt;0.2.3</code>. Dasselbe kompilierte <code>dist-package/</code> lässt sich direkt in <code>--profile web</code> und <code>--profile desktop</code> installieren.
    </td>
  </tr>
</table>

## In Harness: Toolbar und Architektur

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-settings.png" alt="Bridge-DSH-Einstellungsansicht in DeepSeek Harness Web" width="100%">
      <br>
      <b>Einstellungen</b> — Über der <code>MCP</code>-Pille am unteren Rand Modell oder Provider-Overrides, Standard-Workspace, Berechtigungen für neue Sitzungen und reversible Archivierung sperren.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-tasks.png" alt="Bridge-DSH-Aufgabenansicht in DeepSeek Harness Web" width="100%">
      <br>
      <b>Aufgaben</b> — Live-Zähler für aktive, auf Freigabe wartende, unterbrochene und freigebbare Sitzungen, mit Abbruch und Freigabe inaktiver Handles per Klick.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-doctor.png" alt="Bridge-DSH-Diagnoseansicht in DeepSeek Harness Web" width="100%">
      <br>
      <b>Diagnose</b> — Maskierter Gesundheitsüberblick über Bridge-Schalter, lokale Pipe und Token, Storage-Root, Modellkatalog und verbleibenden Warteschlangenstatus.
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/architecture.svg" alt="TLS-gepinnte Pipe, Kontrolltor und Neustart-Übernahme von Bridge-DSH" width="100%">
      <br>
      <b>Architektur und Übernahme</b> — Ein beidseitig gepinntes <code>tls-pinned-v3</code>-Relay speist das Kontrolltor mit drei Tabs, inklusive sitzungsübergreifender Übernahme nach Neustarts und Schutz ausschließlich per Archivierung.
    </td>
  </tr>
</table>

## Schnellstart und Installation

Voraussetzungen: Node.js **22.19+** und DeepSeek Harness **0.2.2+** (`>=0.2.2-rc.1 <0.2.3`). Installieren Sie das vorab gebaute Paket [`@drag0nm/bridge-dsh`](https://www.npmjs.com/package/@drag0nm/bridge-dsh) in das verwendete Harness-Profil (`web` oder `desktop`):

```sh
# Web-Profil
dsh plugin --profile web add @drag0nm/bridge-dsh

# Desktop-Profil (0.2.2+)
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

Starten Sie Harness neu (`dsh web` oder die Desktop-App) und registrieren Sie das installierte stdio-Relay in Ihrem MCP-Client (passen Sie `~/.dsh` bei eigenem `DSH_HOME` an):

```sh
# Antigravity (Beispiel Web-Profil)
agy mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Claude Code (Beispiel Web-Profil)
claude mcp add --transport stdio --scope user dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Codex (Beispiel Web-Profil)
codex mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"
```

<details>
<summary><b>Antigravity <code>mcp_config.json</code>: Timeout und Eager-Tools (optional)</b></summary>

`agy mcp add` schreibt nur den stdio-Befehl; `timeoutSeconds` und `tools.<name>.eager` werden manuell in `~/.gemini/config/mcp_config.json` (oder `<workspace>/.agents/mcp_config.json`) ergänzt und bleiben bei `agy mcp disable` / `enable` erhalten. Bei Antigravitys Standardlimit von 180 s pro Aufruf erhöhen Sie `timeoutSeconds` (z. B. `600` oder `-1`) oder kombinieren `start_task` mit `wait_task(timeoutSec: 150)`.

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["/absoluter/pfad/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"],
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

Öffnen Sie unten rechts in Harness die **MCP**-Pille, prüfen Sie den aktiven Schalter, wählen Sie einen Standard-Workspace und rufen Sie zunächst `harness_status`, `bridge_doctor` und `list_models` auf, um die Verbindung zu bestätigen, bevor Sie Aufgaben starten.

<details>
<summary><b>Aus den Quellen bauen (optional)</b></summary>

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
dsh plugin --profile web add "/absoluter/pfad/Bridge-DSH/dist-package"
```

</details>

## Die 16 bereitgestellten MCP-Tools

| Gruppe | Tools | Zweck |
|---|---|---|
| Diagnose und Übersicht (4) | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | Sperren und Bridge-Zustand lesen, maskierte Selbstprüfung von Pipe, Speicher und Katalog ausführen, erlaubte Modelle und Workspaces auflisten |
| Aufgabenausführung (7) | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | Aufgaben synchron oder im Hintergrund starten, mit Fortschritt alle 30 s warten, die erste fertige Aufgabe aus mehreren IDs abholen, nach `status` filtern, `settling` und Kürzung prüfen, aktive Arbeit abbrechen |
| Sitzungsverwaltung (5) | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | `owned` / `liveStatus` prüfen, inaktive eigene Handles entladen, das letzte Ergebnis einer Sitzung lesen, stapelweise archivieren oder wiederherstellen (`delete_session` zeigt eine Vorschau und schützt Dateien, indem dauerhaftes Löschen abgelehnt wird) |

<details>
<summary><b>Tool-Referenz und Laufzeitverhalten</b></summary>

- **Diagnose und Übersicht:** `harness_status` liefert Schalterzustand, Modell-/Provider-Modus, Freigabe- und Berechtigungseinstellungen, Archivkonfiguration sowie Start- und Speicherfehler. `bridge_doctor` führt schreibgeschützte Prüfungen von Storage-Root, Pipe, Endpunkt und Token, Sitzungen, Modellen, Diensten und Löschwarteschlangen aus, ohne Geheimnisse auszugeben. `list_models` listet erlaubte Provider und Modelle unter der aktiven Sperre, `list_workspaces` die Harness-Workspaces samt Standardmarkierung.
- **Aufgabenausführung und kompakte Ansichten:** `run_task` blockiert bis zum Abschluss, `start_task` kehrt sofort zurück. `wait_task` akzeptiert `timeoutSec` und sollte unter dem Timeout Ihres Clients pro Aufruf bleiben (etwa `150` bei einem Standardlimit von `180 s`, in der Regel `<= 300`; ein Timeout bricht die Aufgabe nie ab und liefert bei aktiver Aufgabe `nextAction: "wait_task"`). `wait_any` akzeptiert `timeoutSec` nach derselben Regel und kehrt zurück, sobald eine der `taskIds[]` fertig ist, während die übrigen weiterlaufen. `get_task` liest den aktuellen Zustand ohne Blockieren, `list_tasks` filtert nach `activeOnly` / `status[]` / `limit` und zeigt `settling`, `cancel_task` fordert den Abbruch an. Mit `verbose: false` enthält die Antwort `taskPreview` und `result.recentTools` statt vollständiger `task` und `result.toolCalls` (`run_task`, `wait_task` und `get_task` liefern standardmäßig `true`; `wait_any` und `get_session_result` `false`).
- **Sitzungslebenszyklus:** `list_sessions` meldet `owned`, `live` und `liveStatus` je Workspace. `release_session` gibt einen inaktiven, bridge-eigenen Handle frei und lässt Sitzungsdateien unberührt. `get_session_result` liefert die letzte Aufgabenzusammenfassung, den Live-Zustand oder den Status `disk-only`. `manage_sessions` zeigt eine Vorschau und führt reversible Archivierungs- und Wiederherstellungsaktionen aus; `delete_session` schützt Sitzungsdateien und lehnt dauerhaftes Löschen stets ab (`PERMANENT_DELETE_UNSUPPORTED`).
- **Transport- und Freigabeschichten:** Ein einzelner `TRANSPORT`-Fehler wird nach kurzer Pause automatisch einmal wiederholt (`transportRetries: 1`); zwei aufeinanderfolgende Fehler markieren die Aufgabe als `failed`. Die MCP-Tool-Freigabe im Client und die Ausführungsfreigabe in Harness bleiben getrennte Schichten: Das Erlauben von `run_task` umgeht niemals Sandbox oder Freigabeschranken von Harness. Das Ändern von Host-Einstellungen außerhalb der Toolbar (etwa `maxConcurrentTasks`, Standard `2`) lädt das Plugin neu und bricht die gehaltenen Aufgaben ab, während nicht eigene Arbeit als `interrupted` abgekoppelt wird.

</details>

## Konfiguration und Dokumentation

- [Installation und Client-Einrichtung (EN)](docs/installation.md) · [安装与客户端接入 (简中)](docs/installation.zh-CN.md)
- [Konfiguration, Modellsperren und Berechtigungen (EN)](docs/configuration.md) · [配置与权限边界 (简中)](docs/configuration.zh-CN.md)
- [Tool-Referenz, Sitzungsbesitz und Wiederherstellung (EN)](docs/usage.md) · [工具参考与恢复 (简中)](docs/usage.zh-CN.md)
- [Fehlerbehebung und Wartungsgrenzen (EN)](docs/troubleshooting.md) · [故障排查 (简中)](docs/troubleshooting.zh-CN.md)
- [Architektur und Design (简中)](docs/design.md) · [Entwicklungsplan und Kompatibilitätsmatrix (简中)](docs/development-plan.md)
- [Contributing (EN)](CONTRIBUTING.md) · [Beitragsleitfaden (简中)](CONTRIBUTING.zh-CN.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Die historischen Prüfprotokolle der 0.2.x-Desktop-Basis bleiben auf Chinesisch: [audit-2026-10-17](docs/audit-2026-10-17.md), [desktop-2026-10-18](docs/desktop-2026-10-18.md), [ui-permissions-2026-10-18](docs/ui-permissions-2026-10-18.md) und [recheck-0.2.4](docs/recheck-0.2.4.md).

## Lizenz

[MIT](LICENSE). Drittanbieter- und eingebettete Abhängigkeitslizenzen stehen in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Weitere Projekte von DRAG0NM

- [Pare-DSH](https://github.com/DRAG0NM/Pare-DSH) — DeepSeek-Harness-Plugin, das Pares schreibgeschützte KI-Datenträgeruntersuchung und die genehmigungsgesteuerte, umkehrbare Quarantäne-Bereinigung in DSH einbindet.
- [Protean-DSH](https://github.com/DRAG0NM/Protean-DSH) — Schaltungsdesign als Daten: Schaltplan, Netlist und ERC-Engine in einem und damit ein nativer EDA-Workflow für DeepSeek-Harness-Agenten.
- [Matlab-DSH](https://github.com/DRAG0NM/Matlab-DSH) — MATLAB / GNU Octave lokal aus DeepSeek Harness ausführen oder eine angemeldete MATLAB-Online-Sitzung steuern.
- [astro-theme-interleaf](https://github.com/DRAG0NM/astro-theme-interleaf) — Mehrsprachiges Astro-Blogtheme für ruhiges Lesen, feine Typografie und eine zurückhaltende japanische Ästhetik.
- [Pare](https://github.com/DRAG0NM/Pare) — Eigenständiger KI-Datenträger-Ermittler für Windows als Desktop- und CLI-Version, mit überprüfbaren Plänen und umkehrbarer Quarantäne.
- [heartwork](https://github.com/DRAG0NM/heartwork) — Local-first-Gesundheitscanvas im Vergleich zur eigenen Baseline, mit einem evidenzgesteuerten KI-Coach.
- [SiteMind](https://github.com/DRAG0NM/SiteMind) — Kognitiver Multi-Agent für Anlagen und Assets, der Handbücher, SOPs, Tarife und Arbeitsaufträge in nachvollziehbare Entscheidungen verwandelt.
