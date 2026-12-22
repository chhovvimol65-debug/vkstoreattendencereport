export interface SettingsFieldErrors {
  storeName?: string;
  storeLat?: string;
  storeLng?: string;
  radius?: string;
  maxAccuracy?: string;
  exchangeRate?: string;
  approvalHours?: string;
  dailyReportTime?: string;
  accDailyReportTime?: string;
  shift1Start?: string;
  shift1End?: string;
  shift2Start?: string;
  shift2End?: string;
  graceMinutes?: string;
  checkInCutoffMinutes?: string;
  nextShiftOpenBeforeMinutes?: string;
}

export interface ValidateSettingsFormInput {
  storeName: string;
  storeLat: string;
  storeLng: string;
  radius: string;
  maxAccuracy: string;
  exchangeRate: string;
  approvalHours: string;
  dailyReportTime: string;
  accDailyReportTime: string;
  shift1Start: string;
  shift1End: string;
  shift2Start: string;
  shift2End: string;
  graceMinutes: string;
  checkInCutoffMinutes: string;
  nextShiftOpenBeforeMinutes: string;
}

export interface ValidateSettingsFormResult {
  nextErrors: SettingsFieldErrors;
  radNum: number;
  parsedMaxAcc: number;
  exRateNum: number;
  cleanReportTime: string;
  cleanAccReportTime: string;
  graceNum: number;
  cutoffNum: number;
  openBeforeNum: number;
}

function parseStrictHHMM(raw: string): string | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec((raw || '').trim());
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

export function validateSettingsForm(
  input: ValidateSettingsFormInput
): ValidateSettingsFormResult {
  const nextErrors: SettingsFieldErrors = {};

  if (!input.storeName.trim()) {
    nextErrors.storeName = 'សូមបញ្ចូលឈ្មោះស្ថាប័ន ឬហាង។';
  }

  const latNum = Number.parseFloat((input.storeLat || '').trim());
  if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
    nextErrors.storeLat = 'Latitude ត្រូវស្ថិតនៅចន្លោះ -90 ដល់ 90។';
  }

  const lngNum = Number.parseFloat((input.storeLng || '').trim());
  if (!Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
    nextErrors.storeLng = 'Longitude ត្រូវស្ថិតនៅចន្លោះ -180 ដល់ 180។';
  }

  const radNum = Number.parseFloat((input.radius || '').trim());
  if (!Number.isFinite(radNum) || radNum <= 0 || radNum > 50_000) {
    nextErrors.radius = 'កាំអនុញ្ញាតត្រូវធំជាង 0 និងមិនលើស 50,000 ម៉ែត្រ។';
  }

  const parsedMaxAcc = Number.parseFloat((input.maxAccuracy || '').trim());
  if (!Number.isFinite(parsedMaxAcc) || parsedMaxAcc < 10 || parsedMaxAcc > 5_000) {
    nextErrors.maxAccuracy = 'Max GPS Accuracy ត្រូវស្ថិតនៅចន្លោះ 10m ដល់ 5,000m។';
  }

  const exRateNum = Number.parseFloat((input.exchangeRate || '').trim());
  if (!Number.isFinite(exRateNum) || exRateNum < 100 || exRateNum > 100_000) {
    nextErrors.exchangeRate = 'អត្រាប្តូរប្រាក់ត្រូវស្ថិតនៅចន្លោះ 100 ដល់ 100,000 ៛។';
  }

  const approvalNum = Number.parseFloat((input.approvalHours || '').trim());
  if (!Number.isFinite(approvalNum) || approvalNum < 0 || approvalNum > 720) {
    nextErrors.approvalHours = 'ម៉ោងពិនិត្យ Payslip ត្រូវស្ថិតនៅចន្លោះ 0 ដល់ 720 ម៉ោង។';
  }

  const cleanReportTime = parseStrictHHMM(input.dailyReportTime);
  if (!cleanReportTime) {
    nextErrors.dailyReportTime = 'ទម្រង់ម៉ោងមិនត្រឹមត្រូវ (HH:MM)។';
  }

  const cleanAccReportTime = parseStrictHHMM(input.accDailyReportTime);
  if (!cleanAccReportTime) {
    nextErrors.accDailyReportTime = 'ទម្រង់ម៉ោងមិនត្រឹមត្រូវ (HH:MM)។';
  }

  const s1Start = parseStrictHHMM(input.shift1Start);
  const s1End = parseStrictHHMM(input.shift1End);
  if (!s1Start) {
    nextErrors.shift1Start = 'សូមជ្រើសម៉ោងចូលវេនទី ១ (HH:MM)។';
  }
  if (!s1End) {
    nextErrors.shift1End = 'សូមជ្រើសម៉ោងចេញវេនទី ១ (HH:MM)។';
  } else if (s1Start && s1Start === s1End) {
    nextErrors.shift1End = 'ម៉ោងចេញវេនទី ១ មិនអាចស្មើម៉ោងចូលទេ។';
  }

  const s2Start = parseStrictHHMM(input.shift2Start);
  const s2End = parseStrictHHMM(input.shift2End);
  if (!s2Start) {
    nextErrors.shift2Start = 'សូមជ្រើសម៉ោងចូលវេនទី ២ (HH:MM)។';
  }
  if (!s2End) {
    nextErrors.shift2End = 'សូមជ្រើសម៉ោងចេញវេនទី ២ (HH:MM)។';
  } else if (s2Start && s2Start === s2End) {
    nextErrors.shift2End = 'ម៉ោងចេញវេនទី ២ មិនអាចស្មើម៉ោងចូលទេ។';
  }

  const graceNum = Number.parseFloat((input.graceMinutes || '').trim());
  if (!Number.isFinite(graceNum) || graceNum < 0 || graceNum > 180) {
    nextErrors.graceMinutes = 'Grace minutes ត្រូវស្ថិតនៅចន្លោះ 0 ដល់ 180 នាទី។';
  }

  const cutoffNum = Number.parseFloat((input.checkInCutoffMinutes || '').trim());
  if (!Number.isFinite(cutoffNum) || cutoffNum < 0 || cutoffNum > 720) {
    nextErrors.checkInCutoffMinutes = 'Cutoff ត្រូវស្ថិតនៅចន្លោះ 0 ដល់ 720 នាទី។';
  }

  const openBeforeNum = Number.parseFloat((input.nextShiftOpenBeforeMinutes || '').trim());
  if (!Number.isFinite(openBeforeNum) || openBeforeNum < 0 || openBeforeNum > 240) {
    nextErrors.nextShiftOpenBeforeMinutes = 'ម៉ោងបើកមុនវេនបន្ទាប់ត្រូវនៅចន្លោះ 0 ដល់ 240 នាទី។';
  }

  return {
    nextErrors,
    radNum: Number.isFinite(radNum) ? radNum : 150,
    parsedMaxAcc: Number.isFinite(parsedMaxAcc) ? parsedMaxAcc : 300,
    exRateNum: Number.isFinite(exRateNum) ? exRateNum : 4000,
    cleanReportTime: cleanReportTime || '18:00',
    cleanAccReportTime: cleanAccReportTime || '18:00',
    graceNum: Number.isFinite(graceNum) ? graceNum : 5,
    cutoffNum: Number.isFinite(cutoffNum) ? cutoffNum : 60,
    openBeforeNum: Number.isFinite(openBeforeNum) ? openBeforeNum : 30,
  };
}
