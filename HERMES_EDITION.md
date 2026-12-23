# OpenDesign Hermes Edition

以 OpenDesign 0.27.4（ed27ee5）為基礎的檢視平台版本：由 Hermes 透過 MCP 建立與修改設計，使用者在網頁中查看並加上標注，Hermes 下次執行時讀取標注並修改。

## 與上游的差異

- 移除 OpenDesign Cloud 登入、註冊、首次設定（onboarding）、額度與邀請介面。
- 移除專案頁的 AI 對話欄、首頁的提示輸入框，以及設定中的 AI 執行環境、自訂指示、記憶與媒體供應商頁面。
- 移除檔案檢視器的分享、截圖送入對話與「標記」繪圖工具；保留「註釋」標注。
- 刪除專案不再等待 Cloud 分享狀態查詢（無 Cloud 時該查詢必定失敗，導致無法刪除）。
- 移除介面上指向上游 GitHub 專案的連結（右上角星數、隱私橫幅、設定頁發行說明、提示輪播）及側欄底部 Discord／X／Email 圖示。
- 首頁改為專案列表。
- 新增 `GET /api/projects/:id/comments?status=&path=`，跨對話列出專案標注。
- MCP 新增 `list_comments`、`update_comment`（`commentIds` 可一次更新多則）；移除 Cloud 登入工具。
- MCP 宣告 `tools.listChanged`，初始化後送出 `tools/list_changed`，客戶端重新連線時會刷新工具清單。
- `OD_VIEWER_EDITION=1` 時，daemon 封鎖 Cloud 登入相關 API、隱藏 AMR 執行環境，MCP 隱藏內建 AI run 與 brief 工具。

## 建置

需要 Node 24 與 Docker。daemon 與網頁在主機建置後疊加到官方 `ghcr.io/nexu-io/od:0.27.4` 映像：

```sh
deploy/scripts/build-hermes-image.sh
```

產出映像 `open-design-hermes:local`，於 Compose 中以 `OPEN_DESIGN_IMAGE=open-design-hermes:local` 使用。

## Hermes 使用方式

```sh
hermes mcp add open-design --command docker --args exec -i open-design /usr/local/bin/node /app/apps/daemon/dist/cli.js mcp --daemon-url http://127.0.0.1:7456
```

流程：`create_project` / `create_artifact` 建立設計 → 使用者在網頁以「註釋」標注元素 → Hermes 以 `list_comments` 讀取未處理標注、`write_file` 修改、`update_comment` 標為 `resolved`。
