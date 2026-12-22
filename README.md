# VK Smart Attendance & HR Management System

ប្រព័ន្ធគ្រប់គ្រងវត្តមាន ការងារ ប្រាក់ខែ និងគណនេយ្យ (`React 19` + `Vite` + `TypeScript` + `Express` + `Vercel API` + `Supabase PostgreSQL`)។

## Environment Variables (Required)

ចម្លង `.env.example` ទៅ `.env` (សម្រាប់ local development) និងកំណត់នៅលើ Vercel Project Settings → Environment Variables៖

- `VITE_SUPABASE_URL` — URL របស់ Supabase Project (ឧ. `https://YOUR_PROJECT_REF.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Publishable / Anon Key របស់ Supabase
- `SUPABASE_SERVICE_ROLE_KEY` — **Server-only** Service Role Key (កុំដាក់ `VITE_` នៅខាងមុខជាដាច់ខាត)។ នៅពេល `NODE_ENV=production` ប្រសិនបើគ្មាន key នេះ `/api/telegram/*` នឹងឆ្លើយ `503` ជានិច្ច ដោយមិន fallback ទៅ anon key ឡើយ។

> **ចំណាំ:** ប្រព័ន្ធប្រើ helper តែមួយ (`src/config/supabaseEnv.ts`) ហើយមិនមានការ hardcode Project Ref ឬ Key ពិតក្នុងកូដទៀតទេ។ ប្រសិនបើភ្លេចកំណត់ `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` ប្រព័ន្ធនឹងបង្ហាញសារជូនដំណឹងជាភាសាខ្មែរ។

## Package Manager & Scripts (npm)

ប្រព័ន្ធប្រើ `npm` (`package-lock.json`)៖

- `npm install` — ដំឡើង dependencies
- `npm run dev` — បើក Express + Vite dev server (port 3000)
- `npm run build` — Build production bundle
- `npm run lint` — ពិនិត្យ TypeScript (`tsc --noEmit`)
- `npm test` — ដំណើរការ unit tests ក្នុង `tests/`

## Database Setup

សូមអាន `supabase/README.md` និង Run `supabase/MASTER_MIGRATION.sql` ក្នុង **Supabase Dashboard -> SQL Editor**។

## Production Deployment (Container & External Cron)

សម្រាប់ការ Deploy លើ Container Host ដែលដើរជានិច្ច (Docker / Cloud Run / Render / Railway / VPS) និងការកំណត់ `CRON_SECRET` ជាមួយ `/api/cron/tick` សូមអាន [មគ្គុទ្ទេសក៍ Deploy & ថែទាំប្រព័ន្ធ (`docs/DEPLOYMENT.md`)](./docs/DEPLOYMENT.md)។

