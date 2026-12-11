# INKFRAME.

自建的 Next.js 內容管理系統。目標：**完全跑在 Cloudflare Workers 免費方案**（每次請求 10 ms CPU），同一份程式碼也能用 Docker 自架（Node + SQLite + 本機磁碟）。

> 狀態：Phase 1 MVP。設計語言：國際主義排版 × 新粗野主義，中性色、單一強調色 `#E4002B`（只用於狀態點與徽章）、2px 實線、4px 硬陰影、無圓角、12 欄網格。

---

## 設計原則（為什麼長這樣）

| 原則 | 做法 |
| --- | --- |
| 伺服器每次請求只做最少的事 | 公開頁面全部是 ISR：第一次請求時產生，之後從 KV 讀快取；**只有**內容變更的 Server Action 呼叫 `revalidatePath` 時才失效。沒有任何時間型 revalidate。 |
| 重活搬到瀏覽器 | Markdown / MDX 在編輯器儲存時於瀏覽器編譯成淨化過的 HAST（含 shiki 程式碼上色）；圖片在瀏覽器讀 Exif、縮放成 640/1280/1920 並轉 WebP 後才上傳。 |
| Workers 禁止 `eval` | 不在伺服器執行 MDX。MDX JSX 只會對應到白名單元件（`Note`、`Callout`、`Figure`、`GitHubRepo`），伺服器用 `hast-util-to-jsx-runtime` 把 HAST 轉成 React。未知元件以惰性文字呈現。 |
| 不做昂貴的密碼雜湊 | 登入只有 **通行金鑰（Passkeys）** 與 **GitHub OAuth**。工作階段存在 D1，cookie 只放隨機 token（資料庫存 SHA-256）。 |
| 所有寫入都走 Server Actions | 沒有公開 REST API。每個 Action 都檢查角色權限（`requireRole` / `can()`），CSRF 由 Server Actions 的 Origin 檢查涵蓋。 |
| 免費額度內 | 只需要 **D1 + KV**。R2、Durable Objects、Queues 都不是必要的。 |

## 專案結構

```
inkframe/
├─ apps/web/                  Next.js 16 App Router 應用
│  ├─ src/app/(site)/         前台：首頁、文章、分類、標籤、頁面
│  ├─ src/app/admin/          後台（client UI + 很薄的 server shell）
│  ├─ src/app/feed/[format]   RSS / Atom / JSON Feed / sitemap / robots（ISR）
│  ├─ src/app/m/[shortId]     媒體代理：防盜連 + Cache API + 長快取
│  ├─ src/server/actions/     所有 Server Actions（RBAC 在這裡強制）
│  ├─ src/server/platform/    平台轉接層：cloudflare.ts（D1/KV）↔ node.ts（SQLite/磁碟）
│  ├─ src/server/storage/     媒體儲存：github（預設）/ s3 / local / d1
│  ├─ src/lib/mdx/            瀏覽器端編譯器 + 淨化 schema + 伺服器端渲染
│  ├─ wrangler.jsonc          Workers 設定（佔位 ID）
│  ├─ open-next.config.ts     KV 增量快取 + D1 tag cache + memory queue
│  └─ scripts/seed.ts         範例內容
├─ packages/ui/               前後台共用的設計 token 與元件
├─ migrations/                Drizzle 產生的 SQLite / D1 migrations
├─ Dockerfile, docker-compose.yml
└─ scripts/smoke.py           Playwright 煙霧測試
```

平台在**建置時**選擇：`INKFRAME_TARGET=cloudflare`（預設）或 `node`。`@platform` 別名讓 better-sqlite3 / fs 不會進入 Worker bundle。

## 需求

- Node.js 22（≥ 20.9）、pnpm（`corepack enable`）
- 部署到 Cloudflare：Cloudflare 帳號（免費方案即可）

```bash
pnpm install
```

---

## 本機開發

### A. 用 Workers 執行環境預覽（推薦，最接近正式環境）

```bash
cd apps/web
cp .dev.vars.example .dev.vars          # 設定 SETUP_TOKEN 等；STORAGE_DRIVER=d1 不需外部服務
pnpm db:migrate:local                   # 套用 migrations 到本機 D1
pnpm seed --sql seed.sql && npx wrangler d1 execute DB --local --file seed.sql   # （選用）範例內容
pnpm preview:cf                         # opennextjs-cloudflare build + preview → http://localhost:8787
```

開啟 `http://localhost:8787/setup`，輸入 `.dev.vars` 裡的 `SETUP_TOKEN` 建立第一位管理員。
`.dev.vars` 設了 `INKFRAME_DEV_LOGIN=1` 時，`/auth/dev` 可在 **localhost** 直接登入（僅供測試，正式環境絕對不要設定）。

### B. `next dev`

```bash
cd apps/web && pnpm dev     # 透過 initOpenNextCloudflareForDev 使用本機 D1/KV
```

---

## 部署到 Cloudflare Workers（免費方案）

需要建立的資源只有兩個：**1 個 D1 資料庫**、**1 個 KV namespace**。

```bash
cd apps/web
npx wrangler login

# 1) D1：把輸出的 database_id 填進 wrangler.jsonc 的「兩個」d1_databases（DB 與 NEXT_TAG_CACHE_D1 指向同一個資料庫）
npx wrangler d1 create inkframe

# 2) KV：把輸出的 id 填進 kv_namespaces 的 NEXT_INC_CACHE_KV
npx wrangler kv namespace create inkframe-cache

# 3) 修改 wrangler.jsonc 的 vars.SITE_URL（你的網址）與 name（Worker 名稱，services 裡的自我參照也要一起改）

# 4) Secrets
npx wrangler secret put SETUP_TOKEN            # 至少 12 字元的隨機字串
npx wrangler secret put CRON_SECRET            # 排程發布用
npx wrangler secret put GITHUB_STORAGE_TOKEN   # 媒體儲存（見下方權限）
npx wrangler secret put GITHUB_CLIENT_ID       # （選用）GitHub 登入
npx wrangler secret put GITHUB_CLIENT_SECRET   # （選用）GitHub 登入（後台 + 留言訪客註冊）
npx wrangler secret put POW_SECRET             # （建議）≥ 32 字元；PoW 驗證碼 HMAC 與 IP 雜湊用。未設定時自動產生並存於 D1 settings（_secret）

# 5) 建立資料表
npx wrangler d1 migrations apply DB --remote

# 6) 建置並部署
pnpm deploy:cf
```

部署後開啟 `https://<你的網域>/setup`，用 `SETUP_TOKEN` 建立管理員，接著在「我的帳號」**立刻新增通行金鑰**或綁定 GitHub（否則工作階段過期後無法再登入）。
再到「設定 → 媒體儲存」填入 GitHub owner / repo / branch / 目錄。

> 只要有任何使用者存在，`/setup` 就會永久停用。可以在完成後刪除 `SETUP_TOKEN` secret。

### 免費方案注意事項

- **Workers Free**：每次請求 10 ms CPU、Worker 壓縮後 ≤ 3 MiB（目前約 1.8 MiB gzip）。
- **KV Free**：每天 1,000 次寫入。ISR 快取只在內容變更後的第一次請求寫入；速率限制計數器因此預設放在 D1（每天 10 萬列寫入），`RATE_LIMIT_KV` 綁定為選用。
- **D1 Free**：5 GB、每天 500 萬列讀取。每次 ISR 命中會查一次 tag cache（`revalidations` 表，極小）。
- **Cron Triggers**：免費。`*/10 * * * *` 用於排程文章發布（`worker.ts` 呼叫內部 `/api/cron/publish`）。

---

## Docker 自架

```bash
cp apps/web/.env.example apps/web/.env      # 填 SETUP_TOKEN、SITE_URL；STORAGE_DRIVER=local
mkdir -p data && sudo chown -R 1000:1000 data
docker compose up -d --build                # http://localhost:3000/setup
```

- 資料：`./data/inkframe.db`（SQLite，啟動時自動套用 migrations）與 `./data/uploads`（媒體）。
- 範例內容（選用，在主機上執行）：`pnpm --filter @inkframe/web seed --sqlite ./data/inkframe.db`
- 排程發布：用主機的 cron 每 10 分鐘呼叫
  `curl -X POST -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/api/cron/publish`
- 不用 Docker：`INKFRAME_TARGET=node pnpm build`，再 `node apps/web/.next/standalone/apps/web/server.js`（記得複製 `.next/static`），或直接 `pnpm --filter @inkframe/web start:node`。

---

## 媒體儲存

| 驅動 | 用途 | 設定 |
| --- | --- | --- |
| `github`（預設） | 把檔案 commit 到指定 repo/branch/目錄 | 後台設定 owner/repo/branch/dir + secret `GITHUB_STORAGE_TOKEN` |
| `s3` | R2 / Backblaze B2 / 阿里雲 OSS / MinIO 等 S3 相容 | 後台設定 endpoint/bucket/region + `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` |
| `local` | Docker / Node 本機磁碟 | `LOCAL_STORAGE_DIR` |
| `d1` | 存在資料庫 blob，適合本機開發或極小站 | 無 |

所有媒體都透過 `/m/<短碼>?w=640|1280|1920` 提供：先檢查 Referer 白名單（後台「防盜連」），再查 Cache API，未命中才讀資料庫與來源，回應 `Cache-Control: public, max-age=31536000, immutable`。

### GitHub 儲存 token 權限

建立 **Fine-grained personal access token**：

- Repository access：**Only select repositories** → 只選媒體用的 repo（建議獨立一個 repo，不要用程式碼 repo）
- Repository permissions：**Contents → Read and write**（Metadata: Read-only 會自動帶入）
- 其他權限一律不給；設定到期日並定期輪替

私有 repo 也可以：媒體由 Worker 帶 token 讀取，瀏覽器不會看到 token。

### GitHub 登入（OAuth App）

GitHub → Settings → Developer settings → OAuth Apps → New：
Homepage `https://<網域>`，Callback `https://<網域>/auth/github/callback`，只需要 `read:user`。
受邀者：後台「使用者與權限」輸入 GitHub 使用者名稱與角色，對方第一次用 GitHub 登入時自動啟用。

---

## 角色與權限

| 角色 | 權限 |
| --- | --- |
| 管理員 admin | 全部，包含使用者、設定、安全與封鎖 |
| 編輯 editor | 所有文章（含他人）的編輯/發布/刪除、頁面、分類標籤、媒體管理、重新生成全站、評論審核 |
| 作者 author | 自己的文章：建立、編輯、發布、刪除；上傳媒體 |
| 投稿者 contributor | 建立與編輯自己的草稿，不能發布 |
| 訪客 guest | 以 GitHub 註冊的留言者：留言、按讚、站內通知（`/me`），無後台權限 |

權限表在 `apps/web/src/lib/rbac.ts`，每個 Server Action 都會檢查。

## 評論、反垃圾與通知（Phase 2）

- **訪客留言**：暱稱 + Email（只存 `sha256(email)`，不存原文、不寄信）；或「GitHub 登入」註冊為 `guest` 角色（不能進後台，管理員可在「使用者與權限」升級）。未設定 GitHub OAuth 時按鈕自動隱藏。
- **文章頁仍是靜態**：留言區是 client island，捲動到附近才讀取 `GET /api/c/<postId>`（與文章頁相同的 ISR 快取，命中時不查資料庫）；核准 / 刪除 / 按讚 / 自動核准的新留言只 `revalidatePath('/api/c/<id>')`，**不會**重新生成文章 HTML。
- **巢狀 3 層**、Markdown 子集（先全部跳脫再產生白名單標籤，只允許 http(s) 連結，`rel="nofollow ugc"`），按讚以 cookie + HMAC(IP) 雙重去重；每篇文章可在編輯器「發布」面板關閉留言，全站開關在「安全與封鎖」。
- **審核佇列**（後台「評論」）：核准 / 垃圾 / 刪除（有回覆時保留「此留言已刪除」佔位）、批次操作、「信任作者」後自動核准、一鍵封鎖 IP。審核模式：全部審核 / 曾通過者免審 / 不審核。
- **自建 PoW 驗證碼**：`POST /api/pow` 發出 HMAC 簽章挑戰（含到期、文章範圍、發出時間）；瀏覽器在 Web Worker 以 WebCrypto SHA-256 求解；伺服器只做 1 次 HMAC + 1 次 SHA-256，並寫入 `pow_used` 保證單次使用。難度依頻率、可疑 UA、WAF「提高難度」規則自動加碼。
- **其他防線**：蜜罐欄位、最短填寫時間（以挑戰發出時間計）、關鍵字（可用 `/正規式/`）→ 標為垃圾、連結數上限、留言 / 按讚 / 挑戰的頻率限制。
- **封鎖與 WAF**（後台「安全與封鎖」）：IP / CIDR（IPv4 / IPv6、可設期限）、規則（UA / 路徑 / 國家 `CF-IPCountry` / IP × 包含 / 等於 / 開頭 / 正規式 → 封鎖或提高難度）、最近攔截事件（依保留天數由排程每小時清理）。**只套用在動態路徑**（留言、按讚、PoW、GitHub 登入、/login、所有 Server Actions），讀者頁面不增加任何查詢。設定以 isolate 記憶體快照（30 秒）讀取，其他 isolate 最多延遲 30 秒生效。管理員永遠不會被封鎖。
- **站內通知**：新留言待審（通知所有具 `comments.moderate` 的人）、回覆已註冊使用者的留言、審核結果。後台側欄顯示未讀數；訪客帳號在 `/me` 查看。Email / WebPush 通道預留 `NotificationChannel` 介面（`src/server/notify.ts`），本版未啟用。
- **OG 圖片**：文章未指定 OG 圖片時，儲存 / 發布會在瀏覽器以 Canvas 繪製 1200×630 卡片（標題 + 站名、站內字型），透過既有媒體流程上傳並作為 `og:image`；標題變更才重畫，舊卡片自動刪除。

## 安全基線（Phase 1）

- 安全標頭：CSP、HSTS、X-Frame-Options DENY、nosniff、Referrer-Policy、Permissions-Policy、COOP
- CSRF：Server Actions 內建 Origin 檢查；唯一的表單 POST 路由（登出）也檢查 Origin
- 速率限制：`/setup`、通行金鑰登入、GitHub callback（D1 或 KV 計數器）
- 內容淨化：瀏覽器編譯後淨化一次，**伺服器寫入前再淨化一次**（不信任客戶端）
- 媒體：拒收 SVG；回應附 `Content-Security-Policy: sandbox`
- 完整 WAF / IP 封鎖 / PoW 驗證碼：見上方 Phase 2
- Node / Docker：IP 取自 `x-real-ip` / `x-forwarded-for`，請放在會覆寫這些標頭的反向代理之後

## 指令

| 指令 | 說明 |
| --- | --- |
| `pnpm typecheck` / `pnpm lint` | 型別檢查 / ESLint |
| `pnpm build` | `next build`（Cloudflare 目標） |
| `pnpm build:cf` | `opennextjs-cloudflare build` |
| `pnpm preview:cf` | 本機 workerd 預覽（本機 D1/KV） |
| `pnpm deploy:cf` | 建置並部署到 Workers |
| `pnpm db:generate` | 修改 `schema.ts` 後產生 migration |
| `pnpm db:migrate:local` | 套用到本機 D1 |
| `pnpm seed --sql seed.sql` / `--sqlite <檔案>` | 範例內容 |
| `python3 scripts/smoke.py <URL> <SETUP_TOKEN> <截圖目錄> [圖片]` | 煙霧測試 |

## Roadmap

- **Phase 1**：資料模型、後台（文章/頁面/分類標籤/媒體/使用者/設定/帳號）、MDX 編輯器、版本、儲存轉接、前台與 SEO、RBAC、安全基線
- **Phase 2（本版）**：評論與審核、WAF / IP 封鎖 / PoW、站內通知、批次狀態、瀏覽器 OG 圖片
- **之後**：中文全文搜尋（Intl.Segmenter + FTS5）、訂閱（RSS/Email）、Email / WebPush 通知、稽核紀錄
- **Phase 3**：作品集（GitHub 同步）、相簿、拖放頁面建構器、友鏈健康檢查、統計報表
