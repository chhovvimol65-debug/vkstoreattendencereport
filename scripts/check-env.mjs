import 'dotenv/config';

const missingKeys = [];

if (!(process.env.VITE_SUPABASE_URL || '').trim()) {
  missingKeys.push('VITE_SUPABASE_URL');
}

if (!(process.env.VITE_SUPABASE_ANON_KEY || '').trim()) {
  missingKeys.push('VITE_SUPABASE_ANON_KEY');
}

const isStrict = /^(1|true|yes)$/i.test((process.env.STRICT_ENV_CHECK || '').trim());

if (missingKeys.length > 0) {
  const details =
    `មិនទាន់រកឃើញ ${missingKeys.join(', ')} នៅក្នុង build environment ទេ។ ` +
    'Vite នឹងបញ្ចូល (bake) អថេរ VITE_* ទៅក្នុង dist/ នៅពេល build; សូមកំណត់ Environment Variables មុនពេល deploy production';

  if (isStrict) {
    console.error(`[prebuild][ERROR] ${details} (បញ្ឈប់ការ build ដោយសារ STRICT_ENV_CHECK=true)។`);
    process.exit(1);
  }

  console.warn(`[prebuild][WARN] ${details} (ការ build នឹងបន្តទៅមុខ)។`);
}
