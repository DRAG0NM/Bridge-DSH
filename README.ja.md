<p align="center">
  <img src="docs/images/ja/banner.svg" alt="Bridge-DSH — DeepSeek Harness 用コントロールパネル＆TLS 認証 MCP ブリッジ" width="100%">
</p>

<h1 align="center">Bridge-DSH</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <b>日本語</b> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="npm" src="https://img.shields.io/npm/v/@drag0nm/bridge-dsh?style=flat-square&color=4D6BFE&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.3.0--rc.4%20%7C%200.4.0--rc.2-334155?style=flat-square&labelColor=1F2328">
  <img alt="プロファイル" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP ツール" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="ライセンス" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Antigravity、Claude Code、Codex から外部エージェントランタイムへコーディング作業を委任すると、次の 3 つの問題ですぐに行き詰まります。クライアントが実行中に無言でモデルや作業ディレクトリを切り替えてしまう、長時間タスクが見えない承認待ちで止まるか通信の瞬断で進捗を失う、ホストの再読み込みで既存セッションが `CONFIG_CONFLICT` になる、というものです。

**Bridge-DSH** は DeepSeek Harness の右下にネイティブのコントロールパネル（設定・タスク・診断）を直接埋め込み、ローカルの相互認証済み TLS 1.3 パイプ（`tls-pinned-v3`）でサービスを公開します。モデルのルーティング、ワークスペース、新規セッション権限はすべてコントロールパネルで固定し、Web 画面からキュー・承認状態・自己診断結果をリアルタイムに確認できます。ワンクリックのキャンセル、アイドルハンドルの解放、再起動をまたぐセッション継続にも対応し、同一の `dist-package/` を `web` と `desktop` の両プロファイルで使えます（`0.3.0-rc.4` / `0.4.0-rc.2`）。

## コア機能マトリクス

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>右下のコントロールゲート</strong><br>
      単一モデルモードではモデルと推論レベルを固定し、プロバイダーモードでは同じプロバイダー内のモデル選択を必要に応じて開放します。新規セッション権限（読み取り専用・ワークスペース書き込み・フルアクセス・既定）は新しく作成する <code>[MCP]</code> セッションにのみ適用されます。
    </td>
    <td width="33%" valign="top">
      <strong>TLS 相互認証パイプ</strong><br>
      <code>bin/stdio.mjs</code> はローカルの名前付きパイプまたは Unix ソケットで通信し、<code>$DSH_HOME/harness-mcp-token.txt</code> から双方の公開鍵 pin を導出します（<code>tls-pinned-v3</code>）。任意の HTTP は既定で無効です。
    </td>
    <td width="33%" valign="top">
      <strong>再起動後の継続と瞬断リトライ</strong><br>
      Harness の再起動や再読み込み後も、ルートと承認ポリシーが一致するアイドル状態の <code>[MCP]</code> セッションはそのまま継続できます。単発の <code>TRANSPORT</code> 瞬断は自動で 1 回リトライし、タスク索引はローカルに 7 日間保持されます。
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <strong>簡潔なスケジューリングと <code>wait_any</code></strong><br>
      <code>start_task</code> で並行してタスクを投入し、<code>wait_any</code> で最初に終わったタスクを待ち、<code>get_session_result</code> で直近の成果を取得します。<code>verbose: false</code> の簡易返却でメインエージェントのコンテキスト消費を抑えられます。
    </td>
    <td width="33%" valign="top">
      <strong>Web でのリアルタイム観測とアーカイブ保護</strong><br>
      Web 画面から実行中・承認待ち・中断タスクをいつでも確認し、クリックでキャンセルやアイドルハンドルの解放ができます。マスク済みの <code>診断</code> スナップショットも表示します。既定は非破壊のアーカイブ保護で、すべてのセッションファイルを保持し、履歴を誤って削除しません。
    </td>
    <td width="33%" valign="top">
      <strong>1 つのパッケージで両プロファイル</strong><br>
      DeepSeek Harness <code>&gt;=0.3.0-rc.4 &lt;0.3.1 || &gt;=0.4.0-rc.2 &lt;0.4.1-0</code> 向けにビルドされ、同一の <code>dist-package/</code> を <code>--profile web</code> と <code>--profile desktop</code> の両方にそのままインストールできます。
    </td>
  </tr>
</table>

## 実画面とアーキテクチャの流れ

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-settings.png" alt="DeepSeek Harness Web 右下の Bridge-DSH 設定ビュー" width="100%">
      <br>
      <b>設定（Settings）</b> — 画面下部の <code>MCP</code> ピルに沿って、単一モデル／プロバイダー、既定ワークスペース、新規セッション権限、可逆なアーカイブ方針をまとめて固定します。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-tasks.png" alt="DeepSeek Harness Web 右下の Bridge-DSH タスクビュー" width="100%">
      <br>
      <b>タスク（Tasks）</b> — 実行中・承認待ち・中断・解放可能なセッション数をリアルタイムに集計し、画面上から実行中タスクのキャンセルとアイドルハンドルの解放ができます。
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/toolbar-doctor.png" alt="DeepSeek Harness Web 右下の Bridge-DSH 診断ビュー" width="100%">
      <br>
      <b>診断（Doctor）</b> — ブリッジのスイッチ、ローカルパイプとトークン、ストレージルート、モデルカタログ、サービス依存、キュー保持状態をマスクして表示し、鍵は一切公開しません。
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/architecture.svg" alt="Bridge-DSH の TLS 相互認証パイプ、3 ビューのゲート、再起動引き継ぎの流れ" width="100%">
      <br>
      <b>パイプと引き継ぎの流れ</b> — <code>tls-pinned-v3</code> のローカルパイプが 3 ビューのコントロールゲートに直結し、再起動をまたぐセッション引き継ぎ（<code>owned</code> / <code>ledger</code> / <code>disk</code>）とアーカイブ保護を連結します。
    </td>
  </tr>
</table>

## クイックスタート・インストール

必要環境：Node.js **24.22.3+**（`^24.22.3 || >=26.13.1`）と DeepSeek Harness **0.3.0-rc.4 / 0.4.0-rc.2**（`>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`）。ビルド済みの [`@drag0nm/bridge-dsh`](https://www.npmjs.com/package/@drag0nm/bridge-dsh) を利用中のプロファイルへ直接インストールします：

```sh
# Web プロファイル
dsh plugin --profile web add @drag0nm/bridge-dsh

# Desktop プロファイル（0.3.0-rc.4 / 0.4.0-rc.2）
dsh plugin --profile desktop add @drag0nm/bridge-dsh
```

Harness（`dsh web` またはデスクトップアプリ）を再起動してから、導入済みディレクトリ配下の stdio リレーを MCP クライアントへ登録します（`DSH_HOME` を変更している場合は `~/.dsh` を置き換えてください）：

```sh
# Antigravity（Web プロファイルの例）
agy mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Claude Code（Web プロファイルの例）
claude mcp add --transport stdio --scope user dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"

# Codex（Web プロファイルの例）
codex mcp add dsh-harness -- node "$HOME/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"
```

<details>
<summary><b>Antigravity <code>mcp_config.json</code> のタイムアウトと常用ツールの eager 設定（任意）</b></summary>

`agy mcp add` は stdio 起動コマンドのみを書き込みます。`timeoutSeconds` と `tools.<name>.eager` は `~/.gemini/config/mcp_config.json`（または `<workspace>/.agents/mcp_config.json`）で手動追加が必要で、その後の `agy mcp disable` / `enable` でも保持されます。Antigravity の既定 180 秒の 1 回呼び出し制限のまま使う場合は、`start_task` と `wait_task(timeoutSec: 150)` を組み合わせるか、`timeoutSeconds` を引き上げてください（例：`600` または `-1`）：

```json
{
  "mcpServers": {
    "dsh-harness": {
      "command": "node",
      "args": ["/絶対パス/.dsh/profiles/web/node_modules/@drag0nm/bridge-dsh/bin/stdio.mjs"],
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

Harness 右下の **MCP** ピルを開いてスイッチがオンであることと既定ワークスペースを確認し、クライアントから `harness_status`、`bridge_doctor`、`list_models` を呼び出して接続を確かめてからタスクを送ってください。

<details>
<summary><b>ソースからビルドして導入する場合（任意）</b></summary>

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
dsh plugin --profile web add "/absolute/path/to/Bridge-DSH/dist-package"
```

</details>

## 公開される 16 個の MCP ツール

| 分類 | ツール | 役割 |
|---|---|---|
| 診断・照会（4） | `harness_status`、`bridge_doctor`、`list_models`、`list_workspaces` | 現在のゲート制約と状態を読み取り、マスク済みのパイプ／ストレージ／モデルカタログ自己診断を実行し、許可されたモデルとワークスペースを一覧表示 |
| タスク実行（7） | `run_task`、`start_task`、`wait_task`、`get_task`、`wait_any`、`list_tasks`、`cancel_task` | 同期またはバックグラウンドでタスクを起動し、30 秒ごとの進捗付きで待機し、複数 ID のうち最初に終わったタスクを待ち、`status` で絞り込み、`settling` と切り詰め情報を確認し、実行中のタスクをキャンセル |
| セッション管理（5） | `list_sessions`、`release_session`、`get_session_result`、`manage_sessions`、`delete_session` | `owned` / `liveStatus` の帰属状態を確認し、アイドル状態の自前ハンドルを解放し、セッションごとの直近結果を読み取り、一括アーカイブ／復元（`delete_session` はプレビューのみで、セッションファイルの完全削除を拒否して保護） |

<details>
<summary><b>ツール早見表と動作の仕組み</b></summary>

- **診断・照会**：`harness_status` はスイッチ状態、モデル／プロバイダーロック、承認と権限のプリセット、自動アーカイブ、起動時やストレージの異常を返します。`bridge_doctor` はストレージルート、パイプとエンドポイント、トークンの可読性、セッション台帳、モデルカタログ、サービス依存、削除待ちの履歴を読み取り専用で自己診断します（秘密情報は出力しません）。`list_models` は現在のロック範囲で利用できるモデルを、`list_workspaces` は利用できるワークスペースを列挙して既定を明示します。
- **タスク実行と簡易ビュー**：`run_task` は終了状態までブロックし、`start_task` はすぐに返ります。`wait_task` の `timeoutSec` はクライアントの 1 回の呼び出しタイムアウトより短く設定してください（既定 180 秒のクライアントなら `150`、通常は `300` 秒以下。タイムアウトしてもタスクはキャンセルされず、実行中なら `nextAction: "wait_task"` が付きます）。`wait_any` も同じ基準で `timeoutSec` をクライアント呼び出しのタイムアウト内に設定し（時間切れで未完了なら `nextAction: "wait_any"`）、`taskIds[]` のいずれかが終わるまで待ち、残りは実行を続けます。`get_task` はブロックせず現在のスナップショットを読み、`list_tasks` は `activeOnly` / `status[]` / `limit` と `settling` に対応し、`cancel_task` はキャンセルを要求します。`verbose: false` を渡すと、完全な本文とツール呼び出しの代わりに `taskPreview` と `result.recentTools` が返ります（`run_task`、`wait_task`、`get_task` は既定 `true`、`wait_any` と `get_session_result` は既定 `false`）。
- **セッションのライフサイクル**：`list_sessions` はワークスペースごとに `owned`、`live`、`liveStatus` を表示します。`release_session` はアイドル状態の自前 live ハンドルを解放し、ファイルと台帳は保持します。`get_session_result` はセッションの直近結果または `disk-only` 状態を読み取り専用で返します。`manage_sessions` はプレビュー後に一括アーカイブと復元を実行し、`delete_session` は既定でアーカイブ保護を行い、完全削除の要求はすべて安全に拒否します（`PERMANENT_DELETE_UNSUPPORTED`）。
- **トランスポートのリトライと 2 層承認**：1 回のリクエストが `TRANSPORT` の一時的失敗で終わると、短いバックオフ後に自動で 1 回だけ再試行します（`transportRetries: 1`）。2 回連続で失敗した場合のみ `failed` と判定します。クライアント側の MCP ツール許可と Harness 内部のツール／サンドボックス承認は独立した層であり、ツールバーやセッションで設定した権限境界を迂回することはありません。ツールバー以外でホスト設定（`maxConcurrentTasks`、既定 `2` など）を変更するとプラグインが再読み込みされ、保持中のタスクはキャンセルされます（自前でないタスクは `interrupted` として detach）。アクティブなタスクがないときに変更してください。

</details>

## 設定・ドキュメント

- [Installation & setup (EN)](docs/installation.md) · [インストールとクライアント接続 (简中)](docs/installation.zh-CN.md)
- [Configuration & permissions (EN)](docs/configuration.md) · [設定・モデルロックと権限境界 (简中)](docs/configuration.zh-CN.md)
- [Tool reference & recovery (EN)](docs/usage.md) · [ツールリファレンスと復旧 (简中)](docs/usage.zh-CN.md) · [Delegating useful work (EN)](docs/delegation.md) · [タスク委任ガイド (简中)](docs/delegation.zh-CN.md)
- [Troubleshooting (EN)](docs/troubleshooting.md) · [トラブルシューティングと保守境界 (简中)](docs/troubleshooting.zh-CN.md)
- [アーキテクチャ設計 (简中)](docs/design.md) · [開発計画と互換性マトリクス (简中)](docs/development-plan.md)
- [Contributing (EN)](CONTRIBUTING.md) · [コントリビューションガイド (简中)](CONTRIBUTING.zh-CN.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## ライセンス

[MIT](LICENSE)。サードパーティおよび同梱依存ライセンスは [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) に記載しています。

## DRAG0NM の他のプロジェクト

- [Pare-DSH](https://github.com/DRAG0NM/Pare-DSH) —— Pare の読み取り専用 AI ディスク調査と、承認を挟む元に戻せる隔離クリーンアップを DSH に組み込む DeepSeek Harness プラグイン。
- [Protean-DSH](https://github.com/DRAG0NM/Protean-DSH) —— 回路設計をデータとして扱う：回路図、ネットリスト、ERC エンジンを一体化し、DeepSeek Harness のエージェントにネイティブな EDA ワークフローを提供。
- [Matlab-DSH](https://github.com/DRAG0NM/Matlab-DSH) —— DeepSeek Harness から MATLAB / GNU Octave をローカルで実行するか、サインイン済みの MATLAB Online セッションを操作。
- [astro-theme-interleaf](https://github.com/DRAG0NM/astro-theme-interleaf) —— 静かな読書体験、洗練されたタイポグラフィ、控えめな和の美学を重視した Astro 製の多言語ブログテーマ。
- [Pare](https://github.com/DRAG0NM/Pare) —— Windows 向けの独立デスクトップ版と CLI を備えた AI ディスク調査ツール。レビュー可能なクリーンアップ計画と元に戻せる隔離を提供。
- [heartwork](https://github.com/DRAG0NM/heartwork) —— 個人のベースラインと比較するローカルファーストの健康キャンバス。エビデンスに基づくゲート付き AI コーチを内蔵。
- [SiteMind](https://github.com/DRAG0NM/SiteMind) —— 施設・資産向けの認知型マルチエージェント。マニュアル、SOP、料金表、作業指示書を来歴付きの意思決定に変換。
