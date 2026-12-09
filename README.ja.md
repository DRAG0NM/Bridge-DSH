<p align="center">
  <img src="docs/images/ja/banner.svg" alt="Bridge-DSH — DeepSeek Harness 用コントロールパネル＆TLS 認証 MCP ブリッジ" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <b>日本語</b> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.3.0-4D6BFE?style=flat-square&labelColor=1F2328">
  <img alt="DeepSeek Harness" src="https://img.shields.io/badge/DSH-0.2.2--rc.1..rc.5-334155?style=flat-square&labelColor=1F2328">
  <img alt="Profiles" src="https://img.shields.io/badge/profiles-Web%20%26%20Desktop-334155?style=flat-square&labelColor=1F2328">
  <img alt="MCP Tools" src="https://img.shields.io/badge/MCP%20tools-16-16A34A?style=flat-square&labelColor=1F2328">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-334155?style=flat-square&labelColor=1F2328">
</p>

Bridge-DSH は、ローカルの TLS 相互認証パイプ経由で DeepSeek Harness エージェントを Claude Code や Codex などの MCP クライアントへ接続するプラグインです。Harness 画面右下のツールバーで、プロバイダー、モデル、既定ワークスペース、新規セッション権限を固定できます。

DeepSeek Harness **0.2.2+**（`engines.dsh >=0.2.2-rc.1 <0.2.3`）に対応しており、単一のビルドで `web` と `desktop` の両プロファイルで動作します。

> サードパーティ製の非公式プラグインであり、DeepSeek、Anthropic、OpenAI とは無関係です。Harness の仕様はプレビュー版のため更新時に変わる可能性があります。

> **アーカイブ専用メンテナンス：** プラグイン内の完全削除機能はすべて無効化されています。`autoCleanupDays` は非停止オプションで古い `[MCP]` セッションをアーカイブするだけで、ファイルや既存の保留削除レコードは変更しません。

## UI プレビュー

<p align="center">
  <img src="docs/images/toolbar.png" alt="DeepSeek Harness Web 0.2.2-rc.5 上の Bridge-DSH 右下コントロールパネル" width="100%">
</p>
<p align="center"><sub>DeepSeek Harness Web 0.2.2-rc.5 実機画面：状態バッジ、制約チップ、単一モデル／プロバイダー切替、ワークスペース・権限選択、アーカイブ管理。</sub></p>

## 主な特徴

- **モデルとプロバイダーを UI 側でロック**：単一モデルモードではモデルと推論レベルを固定します。プロバイダーモードでも既定ではモデルを固定し、許可スイッチをオンにした場合のみ呼び出し側が変更できます。
- **権限は新規セッションのみに適用**：新規セッション権限（読み取り専用／ワークスペース書込／フルアクセス／Harness 既定）は新しく作成する `[MCP]` セッションにのみ適用され、再開・継続時は元の権限を維持します。
- **再起動後もセッションを継続可能**：Harness の再起動や Web UI からの操作後に残ったアイドル状態の `[MCP]` セッションでも、ルートと承認ポリシーが一致すれば `CONFIG_CONFLICT` で弾かず継続できます。
- **タスク追跡と自己診断**：タスク履歴をローカル（`tasks.json`）に 7 日間保存し、待機中は 30 秒ごとに進捗通知を送信します。読み取り専用診断 `bridge_doctor` と自前ハンドル解放 `release_session` も備えています。

## クイックスタート

必要環境：Node.js **22.19+**、npm、Git、DeepSeek Harness **0.2.2-rc.1 .. 0.2.2-rc.5**。

```sh
git clone https://github.com/DRAG0NM/Bridge-DSH.git
cd Bridge-DSH
npm ci
npm run build
```

利用するプロファイル（`web` または `desktop`）に `dist-package/` を追加します：

```sh
# Web プロファイル
dsh plugin --profile web add "/absolute/path/to/Bridge-DSH/dist-package"

# Desktop プロファイル (0.2.2+)
dsh plugin --profile desktop add "/absolute/path/to/Bridge-DSH/dist-package"
```

Harness を再起動してから、MCP クライアントに stdio リレーを登録します：

```sh
# Claude Code
claude mcp add --transport stdio --scope user dsh-harness -- node "/absolute/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"

# Codex
codex mcp add dsh-harness -- node "/absolute/path/to/Bridge-DSH/dist-package/bin/stdio.mjs"
```

Harness 右下の **MCP** ピルを開いて有効化と既定ワークスペースを設定し、クライアントから `harness_status`、`bridge_doctor`、`list_models` を確認してからタスクを送信してください。

## 公開される 16 個の MCP ツール

| 分類 | ツール名 | 概要 |
|---|---|---|
| 診断・参照 | `harness_status`, `bridge_doctor`, `list_models`, `list_workspaces` | 現在の制約設定確認、ストレージ／パイプ／カタログの読み取り専用診断、許可モデル・ワークスペース一覧 |
| タスク実行 | `run_task`, `start_task`, `wait_task`, `get_task`, `wait_any`, `list_tasks`, `cancel_task` | 同期・バックグラウンド実行、進捗付き待機、いずれかのタスクの完了待ち、`status` フィルタ検索、`settling`／切り詰め情報取得、キャンセル |
| セッション管理 | `list_sessions`, `release_session`, `get_session_result`, `manage_sessions`, `delete_session` | `owned` / `liveStatus` の確認、自前アイドルハンドルの解放、セッションの最新結果取得、一括アーカイブ／復元（完全削除は常に拒否） |

- 1 回の `wait_task` では `timeoutSec` を 300 秒以下にしてください。タイムアウトしてもタスクはキャンセルされないため、同じ `taskId` で再度待機できます。
- `verbose: false` は簡易ビュー（`taskPreview` と `result.recentTools`）を返し、完全な `task` と `result.toolCalls` は含みません。`run_task`、`wait_task`、`get_task` は完全ビューが既定、`wait_any` と `get_session_result` は簡易ビューが既定です。
- 1 回のリクエストが `TRANSPORT` で失敗した場合、短い待機後に 1 回だけ自動再試行します。`TRANSPORT` が 2 回続くとタスクは `failed` になります。
- ツールバー以外のホスト設定（`maxConcurrentTasks`、既定 `2` など）を変更するとプラグインが再読み込みされ、プラグインが保持する実行中タスクはキャンセルされます。他のコンポーネントが所有する接続タスクは detach され `interrupted` になります。活動中のタスクがないときに変更してください。

## 接続と権限の境界

1. MCP クライアントは stdio 経由で `dist-package/bin/stdio.mjs` を起動します。
2. リレーは `$DSH_HOME/harness-mcp-token.txt` から相互認証鍵を導出し、ローカル名前付きパイプ（Windows）または Unix ソケット上で TLS 1.3 接続を確立します（`tls-pinned-v3`。任意 HTTP は既定で無効）。
3. **クライアント側で MCP ツール呼び出しを許可しても、Harness 内の危険操作をバイパスするわけではありません**：MCP 許可と Harness 内部のサンドボックス／人間による承認は独立した 2 層です。

## 検証状況

- **オフライン検証（`npm run check`）**：`0.2.2-rc.1` 依存環境で全項目通過（型チェック、ビルド、6 つのテストスイート、`verify-dist.mjs`）。CI は Ubuntu と Windows（Node 22）で実行されます。
- **隔離 `0.2.2-rc.5` Web 実機**：`dsh plugin --profile web add`、起動、TLS パイプ接続、16 ツール登録、`harness_status` / `bridge_doctor` / `list_models` / `list_workspaces`、実ブラウザ上での `shell.overlay` ツールバー描画と操作を確認済みです。
- **未検証項目**：実認証情報を用いたモデル／ツール往復、サイドバーのセッション `…` メニュー操作、`0.2.2+` Desktop 実機バイナリ、macOS/Linux 実機。詳細は [docs/development-plan.md](docs/development-plan.md) を参照してください。

## ドキュメント

- [Installation & setup (EN)](docs/installation.md) · [安装与客户端接入 (简体中文)](docs/installation.zh-CN.md)
- [Configuration & permissions (EN)](docs/configuration.md) · [配置与权限边界 (简体中文)](docs/configuration.zh-CN.md)
- [Tool reference & recovery (EN)](docs/usage.md) · [工具参考与恢复 (简体中文)](docs/usage.zh-CN.md)
- [Troubleshooting (EN)](docs/troubleshooting.md) · [故障排查 (简体中文)](docs/troubleshooting.zh-CN.md)
- [設計仕様 (简体中文)](docs/design.md) · [開発計画・互換性マトリクス (简体中文)](docs/development-plan.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## ライセンス

[MIT](LICENSE)。サードパーティおよび同梱依存ライセンスは [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) に記載しています。
