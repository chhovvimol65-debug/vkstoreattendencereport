import 'dotenv/config';

const missingKeys = [];

if (!(process.env.VITE_SUPABASE_URL || '').trim()) {
  missingKeys.push('VITE_SUPABASE_URL');
}

if (!(process.env.VITE_SUPABASE_ANON_KEY || '').trim()) {
  missingKeys.push('VITE_SUPABASE_ANON_KEY');
}

if (missingKeys.length > 0) {
  console.warn(
    `[prebuild][WARN] មិនទាន់រកឃើញ ${missingKeys.join(', ')} នៅក្នុង build environment ទេ។ ` +
      'Vite នឹងបញ្ចូល (bake) អថេរ VITE_* ទៅក្នុង dist/ នៅពេល build; សូមកំណត់ build args ឬ Environment Variables មុនពេល deploy production (ការ build នឹងបន្តទៅមុខ)។'
  );
}
