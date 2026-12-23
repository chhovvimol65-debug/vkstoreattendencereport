# មគ្គុទ្ទេសក៍ Deploy & ថែទាំប្រព័ន្ធ VK Smart Attendance & HR

ឯកសារនេះណែនាំពីរបៀប Deploy ប្រព័ន្ធ **VK Smart Attendance & HR** នៅលើ **Vercel** ជាគោល (រួមទាំងការដាក់ពុម្ពអក្សរខ្មែរសម្រាប់ Telegram PDF និង **External Cron** រៀងរាល់ ៥ នាទី) ព្រមទាំងរក្សាជម្រើសទី ២ សម្រាប់ការ Deploy ជា **Docker Container**។

---

## ១. វិធីចម្បង (Primary): Deploy លើ Vercel + External Cron

ប្រព័ន្ធត្រូវបានរៀបចំឱ្យរត់លើ **Vercel** (Frontend SPA `dist/` + Serverless API ក្រោម `api/`) ជាមួយលក្ខណៈសំខាន់ៗខាងក្រោម៖

1. **ពុម្ពអក្សរខ្មែរសម្រាប់ Telegram PDF (`assets/fonts/**`):**
   - ឯកសារពុម្ពអក្សរ `NotoSansKhmer-{Regular,Bold}.ttf` និង `NotoSerifKhmer-{Regular,Bold}.ttf` ត្រូវបានផ្ទុកក្នុង Repository ក្រោម `assets/fonts/`។
   - `vercel.json` កំណត់ `"includeFiles": "assets/fonts/**"` និង `"maxDuration": 60` (ឆបគ្នានឹង Vercel Hobby Fluid Compute) លើ `api/**/*.ts` ដើម្បីឱ្យ `@napi-rs/canvas` បង្កើត PDF របាយការណ៍ជាអក្សរខ្មែរច្បាស់ ១០០% ដោយមិនចេញប្រអប់ការ៉េ (`□□□`) និងមានពេលគ្រប់គ្រាន់មុនពេល Timeout។
2. **Environment Variables លើ Vercel Dashboard (`Project Settings → Environment Variables`):**
   - `VITE_SUPABASE_URL` និង `VITE_SUPABASE_ANON_KEY` (Public)
   - `SUPABASE_SERVICE_ROLE_KEY` និង `CRON_SECRET` (**Server-only Secret** — ហាមដាក់ `VITE_` នៅខាងមុខ)
   - *(Optional Strict Build)* អាចកំណត់ `STRICT_ENV_CHECK=true` ដើម្បីឱ្យ `prebuild` (`scripts/check-env.mjs`) បញ្ឈប់ការ Deploy ភ្លាមៗប្រសិនបើភ្លេចកំណត់ `VITE_SUPABASE_*`។
3. **Vercel Hobby & External Cron ៥ នាទីម្តង:**
   - ដោយសារ Vercel Hobby កំណត់ Native Cron ត្រឹម **១ ដង/ថ្ងៃ** ប៉ុណ្ណោះ ទើប `vercel.json` មិនប្រើ `"crons"` ទេ ហើយប្រើ **External Cron** (`cron-job.org` ឬ Google Cloud Scheduler) ហៅ `POST https://YOUR_DOMAIN/api/cron/tick` រៀងរាល់ ៥ នាទីម្តងជំនួស (សូមមើលផ្នែកទី ៤)។

---

## ២. ជម្រើសបន្ទាប់ (Alternative): Deploy ជា Docker Container

សម្រាប់ស្ថាប័នដែលចង់ Host លើ **Google Cloud Run**, **Render**, **Railway**, ឬ **VPS** ដោយប្រើ `server.ts` ក្នុង Container តែមួយ (`Dockerfile`):

- `Dockerfile` ដំណើរការ `NODE_ENV=production node server.ts` លើ Node 22, copy `dist/` និង `assets/` ព្រមទាំងដំឡើង `fonts-noto-core` បន្ថែម និងមាន Scheduler ខាងក្នុងរត់រៀងរាល់ ៣០ វិនាទីជាមួយ Graceful Shutdown (`SIGTERM` / `SIGINT`)។

> **ចំណាំសំខាន់បំផុត (Build Args vs Runtime Env សម្រាប់ Docker):**
> `VITE_SUPABASE_URL` និង `VITE_SUPABASE_ANON_KEY` ត្រូវការ **នៅពេល Build (`docker build --build-arg ...`)** ព្រោះ Vite បញ្ចូល (bake) អថេរ `VITE_*` ទៅក្នុង Static Bundle (`dist/`)។
> ចំណែក `SUPABASE_SERVICE_ROLE_KEY` និង `CRON_SECRET` ត្រូវកំណត់ជា **Runtime Environment Variables** នៅលើ Server តែប៉ុណ្ណោះ (ហាមដាក់ក្នុង `ARG` ឬ Frontend `VITE_*`)។

### ក. Google Cloud Run
- ប្រើ `Dockerfile` នៅ Root គម្រោង និងកំណត់ Port ជា `8080` (`PORT=8080`, `EXPOSE 8080`)។
- កំណត់ Build Substitutions/Args សម្រាប់ `VITE_SUPABASE_URL` និង `VITE_SUPABASE_ANON_KEY`។
- ប្រសិនបើបើក `--min-instances=0` (Scale-to-zero) ត្រូវភ្ជាប់ **Cloud Scheduler** មកហៅ `POST /api/cron/tick` រៀងរាល់ ៥ នាទី (ផ្នែកទី ៤)។

### ខ. Render / Railway
- បង្កើត Web Service ដោយជ្រើស Runtime ជា **Docker** (ប្រើ `Dockerfile` ស្វ័យប្រវត្តិ) និង Health Check Path `/api/health` (Port `8080`)។
- ប្រសិនបើប្រើ Free/Starter plan ដែល Sleep ពេលគ្មាន Traffic ត្រូវកំណត់ External Cron មកហៅ `/api/cron/tick` (ផ្នែកទី ៤)។

### គ. VPS ផ្ទាល់ខ្លួន (Docker / Docker Compose)
1. Build image ដោយបញ្ជូន Public Build Args:
   ```bash
   docker build \
     --build-arg VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co" \
     --build-arg VITE_SUPABASE_ANON_KEY="YOUR_PUBLISHABLE_OR_ANON_KEY" \
     -t vk-smart-attendance:latest .
   ```
2. បង្កើតឯកសារ `.env.production` នៅលើ VPS (កុំ commit ចូល Git) រួចដំណើរការ Container:
   ```bash
   docker run -d \
     --name vk-attendance \
     --restart unless-stopped \
     -p 8080:8080 \
     --env-file .env.production \
     vk-smart-attendance:latest
   ```

---

## ៣. បញ្ជី Environment Variables ទាំងអស់ (`.env.example`)

| អថេរ (Variable) | ប្រភេទ | ពេលត្រូវប្រើ | ការពិពណ៌នា |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Public | Build + Runtime | URL របស់ Supabase Project |
| `VITE_SUPABASE_ANON_KEY` | Public | Build + Runtime | Supabase Anon / Publishable Key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret** | Runtime only | Server-only key។ ក្នុង Production បើគ្មាន `/api/telegram/*` និង `/api/cron/tick` ឆ្លើយ `503` |
| `CRON_SECRET` | **Secret** | Runtime only | ពាក្យសម្ងាត់ចៃដន្យ (យ៉ាងតិច ៣២ តួអក្សរ) សម្រាប់ការពារ `/api/cron/tick` |
| `STRICT_ENV_CHECK` | Config | Build (Optional) | កំណត់ `true` ដើម្បីឱ្យ `prebuild` បញ្ឈប់ build បើខ្វះ `VITE_SUPABASE_*` (លំនាំដើមព្រមាន) |
| `PORT` | Config | Runtime (Docker) | Default ក្នុង Container គឺ `8080` |
| `NODE_ENV` | Config | Runtime | ត្រូវកំណត់ជា `production` |
| `CSP_MODE` | Config | Runtime | មុខងារ CSP ក្នុង Production៖ `report-only` (លំនាំដើម), `enforce`, ឬ `off` |
| `ALLOWED_ORIGIN` | Config | Runtime | (Optional) កំណត់ Origin សម្រាប់ CORS នៅពេលប្រើ `api/telegram/notify.ts` |

បង្កើត `CRON_SECRET` ដែលមានសុវត្ថិភាពដោយពាក្យបញ្ជា៖
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## ៤. ការកំណត់ External Cron (រៀងរាល់ ៥ នាទីម្តង)

សម្រាប់ **Vercel Hobby** (ឬ Container ដែល Scale-to-zero) សូមកំណត់ External Cron Service (ដូចជា **cron-job.org** ឬ **Google Cloud Scheduler**) ឱ្យហៅ Endpoint ខាងក្រោមរៀងរាល់ **៥ នាទីម្តង**៖

- **URL:** `https://YOUR_DOMAIN/api/cron/tick`
- **Method:** `POST` (ឬ `GET`)
- **Header (ជ្រើសមួយ — ហាមដាក់ក្នុង URL Query String):**
  - `Authorization: Bearer <CRON_SECRET>`
  - ឬ `x-cron-secret: <CRON_SECRET>`

### ការការពារការផ្ញើស្ទួន (Idempotency)
- ទោះបី Cron ហៅចូលរៀងរាល់ ៥ នាទីក៏ដោយ ប្រព័ន្ធពិនិត្យម៉ោងនៅភ្នំពេញ (`Asia/Phnom_Penh`) និងរក្សាទុកកាលបរិច្ឆេទដែលបានផ្ញើរួចនៅក្នុងតារាង `settings` នៃ Supabase:
  - របាយការណ៍វត្តមាន៖ `Daily_Report_Last_Sent_Date`
  - របាយការណ៍គណនេយ្យ៖ `Accounting_Daily_Report_Last_Sent_Date`
- ប្រសិនបើថ្ងៃនេះបានផ្ញើរួចហើយ Endpoint នឹងឆ្លើយ `200 OK` ជាមួយ `status: "skipped", reason: "already_sent_today"` ដោយមិនផ្ញើសារ/PDF ម្តងទៀតឡើយ។

### កូដស្ថានភាព HTTP របស់ `/api/cron/tick`
- `503` (`MISSING_CRON_SECRET`): មិនទាន់បានកំណត់ `CRON_SECRET` នៅលើ Server។
- `401` (`UNAUTHORIZED_CRON`): ខ្វះ Header ឬ `CRON_SECRET` មិនត្រឹមត្រូវ (រួមទាំងករណីផ្ញើតាម `?secret=...` Query String)។
- `503` (`MISSING_SUPABASE_SERVICE_ROLE_KEY` / `MISSING_SUPABASE_ENV`): ខ្វះ `SUPABASE_SERVICE_ROLE_KEY` ក្នុង Production ឬខ្វះ Config Supabase។
- `200 OK`: បានត្រួតពិនិត្យ Scheduler ទាំង ២ ដោយជោគជ័យ។

---

## ៥. លំដាប់ដំឡើងដំបូង (Initial Setup Order)

អនុញ្ញាតឱ្យអនុវត្តតាមលំដាប់ខាងក្រោមដើម្បីជៀសវាងបញ្ហាសុវត្ថិភាព និងទិន្នន័យ៖

1. **Database Migration:** បើក Supabase Dashboard → SQL Editor រួច Run `supabase/MASTER_MIGRATION.sql` ទាំងស្រុង។
2. **Deploy Vercel (ឬ Container) & Env:** បញ្ចូល Environment Variables ទាំងអស់លើ Vercel Dashboard រួច Deploy។
3. **ផ្ទៀងផ្ទាត់ Health:** បើក `GET https://YOUR_DOMAIN/api/health` ហើយពិនិត្យឱ្យប្រាកដថា៖
   - `"ok": true`
   - `"supabaseConfigured": true`
   - `"hasServiceRole": true`
   - `"cronConfigured": true`
4. **បង្កើត Admin ដំបូងភ្លាមៗ:** ចូលគេហទំព័រដំបូងគេបង្អស់ ហើយបង្កើតគណនី Admin ដំបូងភ្លាមៗមុនពេលចែករំលែក Link ទៅអ្នកដទៃ (Bootstrap Admin)។
5. **កំណត់ Settings ក្នុង App:** ចូល Login ជា Admin → Settings ដើម្បីបញ្ចូល `Telegram_Bot_Token`, `Telegram_Chat_ID`, ម៉ោងផ្ញើប្រចាំថ្ងៃ និងទិន្នន័យគណនេយ្យ។
6. **ភ្ជាប់ External Cron:** កំណត់ `cron-job.org` ឬ Cloud Scheduler ឱ្យហៅ `POST /api/cron/tick` រៀងរាល់ ៥ នាទី ជាមួយ `Authorization: Bearer <CRON_SECRET>`។

---

## ៦. ការត្រួតពិនិត្យក្រោយ Deploy និងការដោះស្រាយបញ្ហា (Troubleshooting)

### បញ្ជីផ្ទៀងផ្ទាត់ក្រោយ Deploy
- `GET /api/health` ឆ្លើយ `200` ជាមួយ Flags ទាំង ៤ ជា `true`។
- បើក `/` បង្ហាញអេក្រង់ Login / Dashboard ដោយគ្មាន Error ក្នុង Browser Console។
- សាកល្បង `POST /api/cron/tick` **គ្មាន Header** → ត្រូវតែទទួលបាន `401`។
- សាកល្បង `POST /api/cron/tick` **មាន Header ត្រឹមត្រូវ** → ត្រូវតែទទួលបាន `200` JSON មាន `attendance` និង `accounting`។
- សាកល្បងផ្ញើរបាយការណ៍ Telegram សាកល្បងពី Settings → ផ្ទៀងផ្ទាត់ថា PDF បង្ហាញអក្សរខ្មែរច្បាស់ត្រឹមត្រូវ។

### បញ្ហាញឹកញាប់ និងដំណោះស្រាយ
- **Login / ទាញទិន្នន័យមិនបានពេលបើក App:** ពិនិត្យថាតើ `VITE_SUPABASE_URL` និង `VITE_SUPABASE_ANON_KEY` ត្រូវបានបញ្ចូលក្នុង Vercel Environment Variables (ឬ `docker build`) ត្រឹមត្រូវឬអត់។ បើបើក `STRICT_ENV_CHECK=true` ការ Build នឹងផ្អាកភ្លាមបើខ្វះ។
- **`/api/telegram/*` ឬ `/api/cron/tick` ឆ្លើយ `503`:** ត្រួតពិនិត្យ Environment Variables លើ Vercel ថាបានដាក់ `SUPABASE_SERVICE_ROLE_KEY` និង `CRON_SECRET` រួចចុច **Redeploy**។
- **អក្សរខ្មែរនៅក្នុង PDF ចេញជាប្រអប់ការ៉េ (`□□□`):** ត្រូវប្រាកដថា Repository មានឯកសារ `assets/fonts/NotoSansKhmer-*.ttf` និង `NotoSerifKhmer-*.ttf` ហើយ `vercel.json` មាន `"includeFiles": "assets/fonts/**"` (សម្រាប់ Docker ត្រូវប្រើ `Dockerfile` ដែលមាន `COPY --from=builder /app/assets ./assets` និង `fonts-noto-core`)។
- **Build បរាជ័យដោយសារ UTF-8 / Emoji ខូច encoding:** រត់ `npm run check:utf8:fix` ដើម្បីបម្លែង CESU-8 surrogate pairs ទៅជា strict 4-byte UTF-8 ដោយស្វ័យប្រវត្តិ មុនពេល commit។
- **របាយការណ៍មិនផ្ញើពេលដល់ម៉ោង:** ពិនិត្យ `/api/cron/tick` ឆ្លើយ `reason` អ្វី (`disabled`, `missing_telegram_config`, `before_scheduled_time`, ឬ `already_sent_today`)។

---

## ៧. សុវត្ថិភាព ដំណើរការ Cache និងការថែទាំប្រចាំថ្ងៃ (Hardening & Operations)

### ក. Security Headers និង `CSP_MODE` (Production-only)
ក្នុង `NODE_ENV=production` `server.ts` បិទ `X-Powered-By` ហើយបន្ថែម Header សុវត្ថិភាពតាម `src/utils/securityHeaders.ts`៖
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), geolocation=(self), microphone=(), payment=()` (រក្សាសិទ្ធិកាមេរ៉ា QR និង GPS សម្រាប់ Domain ខ្លួនឯង)
- `Cross-Origin-Opener-Policy: same-origin`
- `Strict-Transport-Security: max-age=31536000` (បញ្ចេញ **តែពេល Request ចូលតាម HTTPS** ដោយពិនិត្យ `req.secure` ឬ Header `x-forwarded-proto` — មិនប្រើ `trust proxy`)
- **ការប្រើប្រាស់ `CSP_MODE`:**
  1. `report-only` (**លំនាំដើម**): បញ្ចេញ Header `Content-Security-Policy-Report-Only` ដែលអនុញ្ញាតឱ្យប្រព័ន្ធដើរធម្មតា ប៉ុន្តែកត់ត្រាការបំពានក្នុង Browser Console។ Policy អនុញ្ញាត `'self'`, Supabase (`https://` + `wss://`), Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`), OpenStreetMap tiles (`*.tile.openstreetmap.org` សម្រាប់ GPS Heatmap), និង `data:`/`blob:` (សម្រាប់ PDF/QR/រូបភាព/Canvas)។
  2. **វិធីសាកល្បងមុនប្តូរទៅ `enforce`:** បើក Chrome DevTools → Console & Network ពេលកំពុងប្រើ `CSP_MODE=report-only` រួចចុចសាកល្បងគ្រប់មុខងារ (Login, ស្កេន QR/Camera/GPS, GPS Heatmap, ទាញ PDF/Excel, Telegram ផ្ញើរបាយការណ៍)។ ប្រសិនបើគ្មានសារ `[Report Only] Refused to ...` ទេ ទើបប្តូរ `CSP_MODE="enforce"` ដើម្បីបង្ខំប្រើ `Content-Security-Policy`។
  3. `off`: បិទ CSP Header (ប្រើតែពេលត្រូវ Debug បន្ទាន់)។

### ខ. HTTP Compression និងគោលការណ៍ `Cache-Control`
ក្នុង `NODE_ENV=production` `server.ts` បើក `compression` middleware (gzip/deflate លើឯកសារ Static ធំៗ លើកលែង JSON តូចៗក្រោម 1KB របស់ `/api/*`) និងកំណត់ `Cache-Control` ដូចតទៅ៖
- `/assets/*` (JS/CSS ដែលមាន Hash ក្នុងឈ្មោះឯកសារ)៖ `public, max-age=31536000, immutable`
- `index.html` និង SPA Fallback (`GET *`)៖ `no-cache` ដើម្បីឱ្យ Browser ពិនិត្យកំណែថ្មីជានិច្ចក្រោយ Deploy
- ឯកសារ Static ផ្សេងទៀតក្នុង `dist/` (ឧ. favicon, manifest)៖ `public, max-age=3600`

### គ. Dependencies, `npm audit`, UTF-8 Check និង `npm run lint`
- **Production vs Dev Dependencies:** Build tools (`vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `@types/leaflet`, `@types/qrcode`) ត្រូវបានដាក់ក្នុង `devDependencies` ហើយ `server.ts` import `vite` បែប Dynamic តែក្នុង Dev mode ប៉ុណ្ណោះ។
- **គោលការណ៍ `npm audit`:** ប្រើតែ `npm audit fix` (គ្មាន `--force`)។ **ហាមដាច់ខាត** រត់ `npm audit fix --force` ព្រោះវាបង្ខំទម្លាក់កញ្ចប់ `exceljs` ទៅជំនាន់ចាស់ (`1.7.0`) ដែលអាចបំបែកការ Export Excel។ ការព្រមានដែលនៅសល់ក្នុងខ្សែសង្វាក់ `exceljs` (`unzipper`, `uuid`) ដំណើរការតែលើ Browser សម្រាប់ Export ប៉ុណ្ណោះ។
- **`npm run check:utf8` / `npm run check:utf8:fix`:** ស្កេនរក strict UTF-8 មុន build និង test ជានិច្ច។ ប្រសិនបើមាន Emoji ឬតួអក្សរ 4-byte ក្លាយជា CESU-8 surrogate pair អាចជួសជុលដោយ `npm run check:utf8:fix`។
- **`npm run lint` (`tsc --noEmit`):** ផ្ទៀងផ្ទាត់ TypeScript strict checking តាម `npm run lint` និង unit tests តាម `npm test`។

### ឃ. ការសម្អាត `localStorage` ពេល Logout
នៅពេលអ្នកប្រើចុចចាកចេញ (`store.logout()`), Session អស់សុពលភាព (`persistSession(..., null)`), ឬប្រើ `ErrorBoundary` Reset Session ប្រព័ន្ធហៅ `clearSessionStorage()` ក្នុង `src/services/store/storage.ts` ដើម្បីលុប Key ទិន្នន័យបុគ្គលិក/វត្តមាន/ប្រាក់ខែ/គណនេយ្យ (`sa_*`) ទាំងអស់ចេញពី `localStorage` និង `sessionStorage` ដោយ **រក្សាទុកតែ**៖
- `sa_device_id` (លេខសម្គាល់ឧបករណ៍សម្រាប់ Device Binding)
- `sa_last_login_phone` (លេខទូរស័ព្ទចូលប្រើចុងក្រោយ)
- `vk_ios_chrome_cam_banner_dismissed` និង Key ផ្សេងក្រៅពី `sa_*`
