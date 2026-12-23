# VK Smart Attendance & HR Management System

ប្រព័ន្ធគ្រប់គ្រងវត្តមាន ការងារ ប្រាក់ខែ និងគណនេយ្យ (`React 19` + `Vite` + `TypeScript` + `Express` + `Vercel API` + `Supabase PostgreSQL`)។

## Environment Variables (Required)

ចម្លង `.env.example` ទៅ `.env` (សម្រាប់ local development) និងកំណត់នៅលើ **Vercel → Project Settings → Environment Variables**៖

- `VITE_SUPABASE_URL` — URL របស់ Supabase Project (ឧ. `https://YOUR_PROJECT_REF.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Publishable / Anon Key របស់ Supabase
- `SUPABASE_SERVICE_ROLE_KEY` — **Server-only** Service Role Key (កុំដាក់ `VITE_` នៅខាងមុខជាដាច់ខាត)។ នៅពេល `NODE_ENV=production` ប្រសិនបើគ្មាន key នេះ `/api/telegram/*` និង `/api/cron/tick` នឹងឆ្លើយ `503` ជានិច្ច ដោយមិន fallback ទៅ anon key ឡើយ។
- `CRON_SECRET` — **Server-only** Secret យ៉ាងតិច ៣២ តួអក្សរ សម្រាប់ផ្ទៀងផ្ទាត់ External Cron (`Authorization: Bearer <CRON_SECRET>`) ពេលហៅ `/api/cron/tick`។

> **ចំណាំ:** ប្រព័ន្ធប្រើ helper តែមួយ (`src/config/supabaseEnv.ts`) ហើយមិនមានការ hardcode Project Ref ឬ Key ពិតក្នុងកូដទៀតទេ។ ប្រសិនបើភ្លេចកំណត់ `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` ប្រព័ន្ធនឹងបង្ហាញសារជូនដំណឹងជាភាសាខ្មែរ (អាចកំណត់ `STRICT_ENV_CHECK=true` ក្នុង Production Build ដើម្បីបញ្ឈប់ការ build ដោយស្វ័យប្រវត្តិ)។

## Package Manager & Scripts (npm)

ប្រព័ន្ធប្រើ `npm` (`package-lock.json`)៖

- `npm install` — ដំឡើង dependencies
- `npm run dev` — បើក Express + Vite dev server (port 3000)
- `npm run build` — Build production bundle (`prebuild` ផ្ទៀងផ្ទាត់ UTF-8 និង env vars)
- `npm run lint` — ពិនិត្យ TypeScript (`tsc --noEmit`)
- `npm run check:utf8` — ត្រួតពិនិត្យ strict UTF-8 លើកូដ, API, SQL និងឯកសារ
- `npm run check:utf8:fix` — ជួសជុល CESU-8 surrogate pairs (ឧ. Emoji) ទៅជា 4-byte UTF-8 ដោយស្វ័យប្រវត្តិ
- `npm test` — ដំណើរការ strict UTF-8 check និង unit tests ក្នុង `tests/`

## Database Setup

សូមអាន `supabase/README.md` និង Run `supabase/MASTER_MIGRATION.sql` ក្នុង **Supabase Dashboard → SQL Editor**។

## Production Deployment (Vercel Primary + External Cron)

វិធីសាស្ត្រ Deploy ចម្បងគឺ **Vercel** (`vercel.json` + `api/` + ពុម្ពអក្សរខ្មែរ Noto ដែលភ្ជាប់មកជាមួយក្នុង `assets/fonts/**` និង `maxDuration: 60` សម្រាប់ Telegram PDF) រួមជាមួយ **External Cron** (`cron-job.org` ឬ Google Cloud Scheduler) ហៅ `POST /api/cron/tick` រៀងរាល់ ៥ នាទីម្តង។ សម្រាប់ជំហានលម្អិត (រួមទាំងជម្រើសទី ២ ជា **Docker Container**) សូមអាន [មគ្គុទ្ទេសក៍ Deploy & ថែទាំប្រព័ន្ធ (`docs/DEPLOYMENT.md`)](./docs/DEPLOYMENT.md)។
