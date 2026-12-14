[English](README.md) | **正體中文**

# INKFRAME.

自建的精簡 Next.js 內容管理系統。目標：**完全跑在 Cloudflare Workers 免費方案**（每次請求 10 ms CPU），同一份程式碼也能用 Docker 自架（Node + SQLite + 本機磁碟）。

> 狀態：Phase 1–4 已完成（內容管理、評論與反垃圾、稽核 / 回收桶 / 搜尋、頁面建構器與 Email 訂閱、統計、系統診斷、備份與還原）。設計語言：國際主義排版 × 新粗野主義，中性色、單一強調色 `#E4002B`（只用於狀態點與徽章）、2px 實線、4px 硬陰影、無圓角、12 欄網格。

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
│  ├─ src/app/(site)/         前台：首頁、文章、分類、標籤、頁面、作品、相簿、友鏈、搜尋、訂閱
│  ├─ src/app/admin/          後台（client UI + 很薄的 server shell）
│  ├─ src/app/feed/           RSS / Atom / JSON Feed（全站、分類、標籤）/ sitemap / robots（ISR）
│  ├─ src/app/m/[shortId]     媒體代理：防盜連 + Cache API + 長快取
│  ├─ src/server/actions/     所有 Server Actions（RBAC 在這裡強制）
│  ├─ src/server/platform/    平台轉接層：cloudflare.ts（D1/KV）↔ node.ts（SQLite/磁碟）
│  ├─ src/server/storage/     媒體儲存：github（預設）/ s3 / local / d1
│  ├─ src/lib/mdx/            瀏覽器端編譯器 + 淨化 schema + 伺服器端渲染
│  ├─ src/i18n/{en,zh-Hant}/  介面字串（每次建置只打包一種語言）
│  ├─ wrangler.jsonc          Workers 設定（請換成你自己的 ID）
│  ├─ open-next.config.ts     KV 增量快取 + D1 tag cache + memory queue
│  └─ scripts/seed.ts         範例內容
├─ packages/ui/               前後台共用的設計 token 與元件
├─ migrations/                Drizzle 產生的 SQLite / D1 migrations
├─ Dockerfile, docker-compose.yml
└─ scripts/                   Playwright 煙霧 / 安全測試、i18n 檢查、測試輔助工具
```

平台在**建置時**選擇：`INKFRAME_TARGET=cloudflare`（預設）或 `node`。`@platform` 別名讓 better-sqlite3 / fs 不會進入 Worker bundle。

### 介面語言（`INKFRAME_LOCALE`）

每個安裝只有**一種**介面語言，在**建置時**決定：

| `INKFRAME_LOCALE` | 語言 |
|---|---|
| `en`（預設） | English |
| `zh-Hant` | 正體中文 |

- 前台、後台、設定、登入、Email、通知、週報、Feed 標題、OG 圖、錯誤頁、驗證訊息、CSV 標題、稽核標籤、區塊編輯器、搜尋介面都跟著它；`<html lang>`、JSON-LD `inLanguage`、RSS `<language>`、`og:locale` 與 Intl 日期格式也是。
- 沒有 `/zh/` 路徑、沒有執行期切換、不看 cookie / Accept-Language；**改語言要重新建置**。
- `@locale/<namespace>` 在建置時別名到 `apps/web/src/i18n/<locale>/`，只有選定的字典會被打包。
- 使用者內容與資料庫資料不會被翻譯；只有網站名稱 / 描述的**預設值**跟著語言。
- 搜尋在兩種語言下都支援中文斷詞（CJK 以 `Intl.Segmenter` + 雙字詞處理）。
- 字串在 `apps/web/src/i18n/en/*.ts`（型別來源）與 `zh-Hant/*.ts`；`pnpm i18n:check`（`node scripts/i18n-check.mjs`）會在 `src/i18n` 以外的 `src/` 出現中文、或兩邊 key 不一致時失敗。

```bash
INKFRAME_LOCALE=zh-Hant pnpm deploy:cf                                  # Workers
INKFRAME_LOCALE=zh-Hant docker compose up -d --build                    # Docker（build arg）
docker build --build-arg INKFRAME_LOCALE=zh-Hant -t inkframe .
```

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

# 1) D1：把輸出的 database_id 填進 wrangler.jsonc 的「兩個」d1_databases
#    （DB 與 NEXT_TAG_CACHE_D1 指向同一個資料庫）
npx wrangler d1 create inkframe

# 2) KV：把輸出的 id 填進 kv_namespaces 的 NEXT_INC_CACHE_KV
npx wrangler kv namespace create inkframe-cache

# 3) 修改 wrangler.jsonc 的 vars.SITE_URL（你的網址）與 name（Worker 名稱，services 裡的自我參照也要一起改）。
#    vars.STORAGE_DRIVER 設成你要的媒體驅動（見「媒體儲存」）。

# 4) Secrets
npx wrangler secret put SETUP_TOKEN            # 至少 12 字元的隨機字串
npx wrangler secret put CRON_SECRET            # 排程發布用
npx wrangler secret put GITHUB_STORAGE_TOKEN   # 媒體儲存（見下方權限）
npx wrangler secret put GITHUB_CLIENT_ID       # （選用）GitHub 登入
npx wrangler secret put GITHUB_CLIENT_SECRET   # （選用）GitHub 登入（後台 + 留言訪客註冊）
npx wrangler secret put POW_SECRET             # （建議）≥ 32 字元；PoW 驗證碼 HMAC 與 IP 雜湊用。
                                               #   未設定時自動產生並存於 D1 settings（_secret）
npx wrangler secret put GITHUB_SYNC_TOKEN      # （選用）作品 ↔ GitHub repo 同步超過每小時 60 次時使用
npx wrangler secret put RESEND_API_KEY         # （選用）透過 Resend 寄送 Email 訂閱
npx wrangler secret put RESEND_FROM            # （選用）寄件者，網域須在 Resend 驗證
npx wrangler secret put BACKUP_GITHUB_TOKEN    # （選用）自動備份推送到私有 repo；
                                               #   fine-grained token，只授權備份 repo 的 Contents 讀寫

# 5) 建立資料表
npx wrangler d1 migrations apply DB --remote

# 6) 建置並部署（介面語言在建置時決定：預設 en；中文站請加 INKFRAME_LOCALE=zh-Hant）
INKFRAME_LOCALE=zh-Hant pnpm deploy:cf
```

部署後開啟 `https://<你的網域>/setup`，用 `SETUP_TOKEN` 建立管理員，接著在「我的帳號」**立刻新增通行金鑰**或綁定 GitHub（否則工作階段過期後無法再登入）。
再到「設定 → 媒體儲存」填入 GitHub owner / repo / branch / 目錄。

> 只要有任何使用者存在，`/setup` 就會永久停用。可以在完成後刪除 `SETUP_TOKEN` secret。

### 免費方案注意事項

- **Workers Free**：每次請求 10 ms CPU、Worker 壓縮後 ≤ 3 MiB（目前約 2.1 MiB gzip）。
- **KV Free**：每天 1,000 次寫入。ISR 快取只在內容變更後的第一次請求寫入；速率限制計數器因此預設放在 D1（每天 10 萬列寫入），`RATE_LIMIT_KV` 綁定為選用。
- **D1 Free**：5 GB、每天 500 萬列讀取。每次 ISR 命中會查一次 tag cache（`revalidations` 表，極小）。
- **Cron Triggers**：免費。`*/10 * * * *` 執行排程發布與其他背景工作（`worker.ts` 呼叫內部 `/api/cron/publish`）。
- **Resend Free**（選用）：內建上限預設每天 90 封、每月 3,000 封。

---

## Docker 自架

```bash
cp apps/web/.env.example apps/web/.env      # 填 SETUP_TOKEN、SITE_URL；STORAGE_DRIVER=local
mkdir -p data && sudo chown -R 1000:1000 data
docker compose up -d --build                # http://localhost:3000/setup（英文介面；中文：INKFRAME_LOCALE=zh-Hant docker compose up -d --build）
```

- 資料：`./data/inkframe.db`（SQLite，啟動時自動套用 migrations）與 `./data/uploads`（媒體）。
- 範例內容（選用，在主機上執行）：`pnpm --filter @inkframe/web seed --sqlite ./data/inkframe.db`
- 排程工作：用主機的 cron 每 10 分鐘呼叫
  `curl -X POST -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/api/cron/publish`
- 不用 Docker：`INKFRAME_TARGET=node pnpm build`，再 `node apps/web/.next/standalone/apps/web/server.js`（記得複製 `.next/static`），或直接 `pnpm --filter @inkframe/web start:node`。
- 請放在會覆寫 `x-real-ip` / `x-forwarded-for` 的反向代理之後（用戶端 IP 取自這些標頭）。

---

## 媒體儲存

| 驅動 | 用途 | 設定 |
| --- | --- | --- |
| `github`（預設） | 把檔案 commit 到指定 repo/branch/目錄 | 後台設定 owner/repo/branch/dir + secret `GITHUB_STORAGE_TOKEN` |
| `s3` | Cloudflare R2（選用）、Backblaze B2、阿里雲 OSS、MinIO 等 S3 相容 | 後台設定 endpoint/bucket/region + `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` |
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
| 管理員 admin | 全部，包含使用者、設定、安全與封鎖、備份與還原、系統診斷 |
| 編輯 editor | 所有文章（含他人）的編輯/發布/刪除、頁面、分類標籤、媒體管理、重新生成全站 / 清除快取、評論審核、友鏈 / 作品 / 相簿、統計 |
| 作者 author | 自己的文章：建立、編輯、發布、刪除；上傳媒體 |
| 投稿者 contributor | 建立與編輯自己的草稿，不能發布 |
| 訪客 guest | 以 GitHub 註冊的留言者：留言、按讚、站內通知（`/me`），無後台權限 |

權限表在 `apps/web/src/lib/rbac.ts`，每個 Server Action 與後台 API 都在伺服器端檢查；後台「使用者與權限」有完整權限矩陣。`scripts/smoke_p4.py` 以每個角色直接呼叫 Server Action 驗證被拒。

## 內容與前台（Phase 1）

- 後台：文章、頁面、分類標籤、媒體庫、使用者、設定、帳號管理。
- MDX 編輯器（瀏覽器端編譯）與版本紀錄；排程發布。
- 前台與 SEO：canonical 網址、Open Graph、JSON-LD、sitemap、robots、RSS / Atom / JSON Feed。
- 儲存轉接層、RBAC 與下方的安全基線。

## 評論、反垃圾與通知（Phase 2）

- **訪客留言**：暱稱 + Email（只存 `sha256(email)`，不存原文、不寄信）；或「GitHub 登入」註冊為 `guest` 角色（不能進後台，管理員可在「使用者與權限」升級）。未設定 GitHub OAuth 時按鈕自動隱藏。
- **文章頁仍是靜態**：留言區是 client island，捲動到附近才讀取 `GET /api/c/<postId>`（與文章頁相同的 ISR 快取，命中時不查資料庫）；核准 / 刪除 / 按讚 / 自動核准的新留言只 `revalidatePath('/api/c/<id>')`，**不會**重新生成文章 HTML。
- **巢狀 3 層**、Markdown 子集（先全部跳脫再產生白名單標籤，只允許 http(s) 連結，`rel="nofollow ugc"`），按讚以 cookie + HMAC(IP) 雙重去重；每篇文章可在編輯器「發布」面板關閉留言，全站開關在「安全與封鎖」。
- **審核佇列**（後台「評論」）：核准 / 垃圾 / 刪除（有回覆時保留「此留言已刪除」佔位）、批次操作、「信任作者」後自動核准、一鍵封鎖 IP。審核模式：全部審核 / 曾通過者免審 / 不審核。
- **自建 PoW 驗證碼**：`POST /api/pow` 發出 HMAC 簽章挑戰（含到期、文章範圍、發出時間）；瀏覽器在 Web Worker 以 WebCrypto SHA-256 求解；伺服器只做 1 次 HMAC + 1 次 SHA-256，並寫入 `pow_used` 保證單次使用。難度依頻率、可疑 UA、WAF「提高難度」規則自動加碼。
- **其他防線**：蜜罐欄位、最短填寫時間（以挑戰發出時間計）、關鍵字（可用 `/正規式/`）→ 標為垃圾、連結數上限、留言 / 按讚 / 挑戰的頻率限制。
- **封鎖與 WAF**（後台「安全與封鎖」）：IP / CIDR（IPv4 / IPv6、可設期限）、規則（UA / 路徑 / 國家 `CF-IPCountry` / IP × 包含 / 等於 / 開頭 / 正規式 → 封鎖或提高難度）、最近攔截事件（依保留天數由排程每小時清理）。**只套用在動態路徑**（留言、按讚、PoW、GitHub 登入、/login、所有 Server Actions），讀者頁面不增加任何查詢。設定以 isolate 記憶體快照（30 秒）讀取，其他 isolate 最多延遲 30 秒生效。管理員永遠不會被封鎖。
- **站內通知**：新留言待審（通知所有具 `comments.moderate` 的人）、回覆已註冊使用者的留言、審核結果。後台側欄顯示未讀數；訪客帳號在 `/me` 查看。WebPush 通道預留 `NotificationChannel` 介面（`src/server/notify.ts`）。
- **OG 圖片**：文章未指定 OG 圖片時，儲存 / 發布會在瀏覽器以 Canvas 繪製 1200×630 卡片（標題 + 站名、站內字型），透過既有媒體流程上傳並作為 `og:image`；標題變更才重畫，舊卡片自動刪除。

## 稽核、回收桶、搜尋、友鏈、作品、相簿（Phase 3a）

- **稽核日誌**（後台「稽核日誌」，僅管理員）：所有後台變更（文章、頁面、分類標籤、媒體、留言審核、使用者、工作階段、通行金鑰、設定、封鎖 / WAF、友鏈、作品、相簿、回收桶）各寫一筆：操作者、動作、對象、變更前後欄位摘要（大欄位只記字數、密鑰遮蔽）、HMAC 雜湊後的 IP、時間。可依操作者 / 對象 / 動作 / 日期 / 關鍵字篩選。保留天數為設定（預設 180 天），排程每小時清理。
- **回收桶**：刪除改為移到回收桶。文章 / 頁面保留原列（`deleted_at`，狀態暫時轉為草稿，所有公開查詢自然排除），其他項目（媒體、分類、標籤、留言、友鏈、作品、相簿）以快照保存並從原表移除；媒體檔案在永久刪除前不會從儲存刪除。還原放回原 id 與網址；文章 / 頁面恢復原發布狀態。超過保留天數（預設 30 天）由排程永久刪除。編輯器「版本」面板每個舊版本旁有 ↺ 一鍵還原。
- **搜尋**：儲存 / 發布時在伺服器把文章 / 頁面 / 作品抽成精簡文件（`search_docs`，只在這時解析一次 HAST）；`/api/search/meta` 與 `/api/search/<n>`（每片 120 篇）是 ISR JSON，內容變更才重新生成。查詢完全在瀏覽器：`Intl.Segmenter` 中文斷詞 + 雙字元、程式術語（`C++`、`C#`、`.NET`、`node.js`、`std::vector`、camelCase / snake_case 拆詞）、權重 標題 > 標籤 > 小標 > 內文、結果高亮。頂部搜尋框或 ⌘K / Ctrl+K（或 `/`）開啟對話框；`/search?q=` 為完整頁。Worker CPU 與查詢無關。不使用任何 AI 模型或 embedding。
- **友鏈**（後台「友鏈」、前台 `/links`）：名稱、網址、頭像、描述、分組、排序（可拖曳）。排程每 10 分鐘檢查最多 N 個（預設 6，距上次超過 60 分鐘者）：先 HEAD，失敗再 GET，逾時 5 秒 → 每個最多 2 個 subrequest。連續失敗 3 次標記「失聯」並發送站內通知（恢復時也通知）；前台失聯者淡色顯示或隱藏（設定）。只有狀態改變才重新生成 `/links`。
- **作品**（後台「作品」、前台 `/works`、`/works/<slug>`）：封面、簡介、說明、標籤、連結、可綁定 GitHub repo。排程同步 stars / forks / 描述 / 語言 / topics / pushed_at：條件式請求（ETag → 304 不計入額度）、預設不帶 token（每小時 60 次；可設 `GITHUB_SYNC_TOKEN` secret），接近額度上限會暫停到重置時間；數值改變才重新生成頁面。
- **相簿**（後台「相簿」、前台 `/photos`、`/photos/<slug>`）：由媒體庫圖片組成，拖曳排序、說明、封面。瀏覽器上傳時讀 Exif（相機、鏡頭、焦距、光圈、快門、ISO、拍攝時間）；**GPS 預設不保存**（瀏覽器不讀、伺服器再過濾一次；設定可保留）。圖片本身在瀏覽器重新編碼為 WebP，不含任何中繼資料。前台為瀑布流 + lightbox（← → Esc）+ Exif 面板，`srcset` 640/1280/1920 + lazy loading。
- **前台導覽**：設定 →「前台導覽」可開關 作品 / 相簿 / 友鏈 / 搜尋。
- **排程**（同一個 `*/10` Cron Trigger）：排程發布 → 友鏈檢查 → GitHub 同步 → 搜尋文件補建（舊文章）→ 寄送 Email → 備份 → 週報 → 每小時：安全事件 / 稽核 / 回收桶清理。`POST /api/cron/publish?force=1&only=links,works,search,cleanup`（帶 `x-cron-secret`）可手動執行。
- 測試：`scripts/mock_outbound.py` 模擬友鏈目標與 GitHub API，`scripts/smoke.py` 第 5、6 個參數為 mock 位址與測試相片（`scripts/make_test_photo.py` 產生含 Exif + GPS 的 JPEG）。

## 頁面建構器、Email 訂閱、分類 Feed（Phase 3b）

- **區塊頁面建構器**（後台「頁面 → 新增區塊頁面」）：11 種區塊（主視覺、Markdown/MDX 文字、圖片、相簿、作品、文章列表、友鏈、CTA、2–3 欄、間距、嵌入）。嵌入採白名單（YouTube nocookie、Vimeo、CodePen、Spotify、Figma）。支援滑鼠與鍵盤拖放、與前台相同渲染器的即時預覽、伺服器端驗證、版本與一鍵還原、草稿自動儲存。前台區塊頁面為靜態 / ISR；動態區塊的資料只在頁面重新生成時讀取。
- **透過 Resend 的 Email 訂閱**（選用）：雙重確認，受 PoW、蜜罐、最短填寫時間、每 IP 頻率限制與封鎖 / WAF 保護；回應不會透露該地址是否已存在。訂閱者可選擇全部或特定分類與標籤。文章第一次公開發布時排入一次寄送；排程在每日與每月上限內透過 Resend batch API 寄出。退訂遵循 RFC 8058（一鍵 `List-Unsubscribe-Post`）。後台「訂閱者」：人數、額度、篩選與搜尋、CSV 匯出、寄送紀錄與停止按鈕。**未設定 `RESEND_API_KEY` 與 `RESEND_FROM` 時，所有 Email 功能關閉，訂閱表單隱藏。**
- **分類與標籤 Feed**：`/feed/category/<slug>/{rss|atom|json}` 與 `/feed/tag/<slug>/{rss|atom|json}`，以 ISR 提供並列在 `/subscribe`。

## 統計、診斷、備份與還原（Phase 4）

- **統計**（後台「統計」）：不使用 Cookie、不存 IP。前台維持靜態快取，瀏覽器載入後以 `sendBeacon` 送出 `/api/hit`（同源、過濾機器人、每個 isolate 記憶體限流），每次一個 D1 batch 更新每日計數（路徑、來源網站、國家、裝置、瀏覽器）。不重複訪客用「每日更換的加鹽雜湊」計算、隔天刪除。尊重 DNT / GPC；預設不計已登入者。期間選擇、SVG 圖表、熱門頁面、來源、國家、裝置；文章編輯器顯示該篇瀏覽數；每週一站內週報；保留天數可設定。
- **系統診斷**（僅管理員）：版本 / commit / Worker 版本、執行環境、資料庫 migration、D1 / KV / 媒體儲存連線、每次排程與各工作的耗時與結果（保留 7 天）、免費額度估計、secrets 是否設定（不顯示內容）、最近伺服器錯誤（保留 14 天 / 500 筆）、清除快取按鈕。建置時設定 `INKFRAME_COMMIT=$(git rev-parse --short HEAD)` 可顯示 commit。
- **備份與還原**（僅管理員）：
  - 下載：瀏覽器分段匯出全部內容為一個 NDJSON（可含存在 D1 的媒體檔），不含工作階段、通行金鑰、密鑰與暫存資料。
  - 自動：設定 `BACKUP_GITHUB_TOKEN` 後，排程每天（可調）把內容打包成 ≤ 1 MiB 的 NDJSON 分檔，用 Git Data API 推到你在「備份與還原」指定的私有 GitHub repo（repo、branch 與資料夾皆為設定）；資料量大時分多輪上傳、全部完成才 commit；舊版本留在 git 歷史；失敗重試 3 次後發站內通知。
  - 還原：上傳下載檔或 GitHub 資料夾裡的所有 `.ndjson`，先試算差異（不寫入），確認後先自動下載一份目前資料，再分段寫入（合併：略過已存在的 id；或「還原到空白站」），寫入稽核日誌並重新生成全站。

## 安全

- 安全標頭：CSP、HSTS、X-Frame-Options DENY、nosniff、Referrer-Policy、Permissions-Policy、COOP
- 驗證：只有通行金鑰（WebAuthn）與 GitHub OAuth，沒有密碼；工作階段存在資料庫，cookie 只放隨機 token（以雜湊儲存）
- CSRF：Server Actions 內建 Origin 檢查；唯一的表單 POST 路由（登出）也檢查 Origin
- 每個 Server Action 與後台 API 都在伺服器端強制 RBAC
- 速率限制：`/setup`、通行金鑰登入、GitHub callback、留言、按讚、PoW 挑戰、訂閱（D1 或 KV 計數器）
- 內容淨化：瀏覽器編譯後淨化一次，**伺服器寫入前再淨化一次**（不信任客戶端）
- 媒體：拒收 SVG；上傳以 magic bytes 比對 MIME 類型；回應附 `Content-Security-Policy: sandbox`
- WAF / IP 與 CIDR 封鎖 / PoW 驗證碼 / 蜜罐：見 Phase 2
- 隱私：留言者 Email 只存 SHA-256；IP 只存 HMAC 雜湊；無 Cookie 統計；相片預設移除 GPS
- Node / Docker：IP 取自 `x-real-ip` / `x-forwarded-for`，請放在會覆寫這些標頭的反向代理之後

## 指令

| 指令 | 說明 |
| --- | --- |
| `pnpm typecheck` / `pnpm lint` | 型別檢查 / ESLint |
| `pnpm i18n:check` | 檢查未翻譯字串與兩種語言的 key 是否一致 |
| `pnpm build` | `next build`（Cloudflare 目標） |
| `pnpm build:cf` | `opennextjs-cloudflare build` |
| `pnpm preview:cf` | 本機 workerd 預覽（本機 D1/KV） |
| `pnpm deploy:cf` | 建置並部署到 Workers |
| `pnpm db:generate` | 修改 `schema.ts` 後產生 migration |
| `pnpm db:migrate:local` | 套用到本機 D1 |
| `pnpm seed --sql seed.sql` / `--sqlite <檔案>` | 範例內容 |
| `python3 scripts/smoke.py <URL> <SETUP_TOKEN> <截圖目錄> [圖片] [mock URL] [相片]` | 煙霧測試（先啟動 `scripts/mock_outbound.py`） |
| `python3 scripts/smoke_p4.py …` / `scripts/security_p4.py …` | Phase 4 與安全測試 |

## Roadmap

- **Phase 1** ✓：資料模型、後台（文章/頁面/分類標籤/媒體/使用者/設定/帳號）、MDX 編輯器、版本、儲存轉接、前台與 SEO、RBAC、安全基線
- **Phase 2** ✓：評論與審核、WAF / IP 封鎖 / PoW、站內通知、批次狀態、瀏覽器 OG 圖片
- **Phase 3a** ✓：稽核日誌、回收桶 + 一鍵還原版本、瀏覽器端全文搜尋、友鏈健康檢查、作品 + GitHub 同步、相簿
- **Phase 3b** ✓：拖放頁面建構器、分類 / 標籤 RSS 與 JSON Feed、Email 訂閱（Resend）
- **Phase 4** ✓：無 Cookie 統計與週報、系統診斷、備份（下載 + 自動推送私有 GitHub repo）與還原、RBAC 補齊與權限矩陣
- **之後**：WebPush

## 授權

本專案以 [MIT License](LICENSE) 授權釋出。Copyright (c) 2026 transfermer.
