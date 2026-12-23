import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { repairCesu8Buffer, checkAndFixUtf8Workspace } from '../scripts/check-utf8.mjs';

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.sql',
  '.json',
  '.md',
]);

function collectTargetFiles(rootDir: string): string[] {
  const results: string[] = [];
  const targets = ['src', 'api', 'supabase', 'tests', 'server.ts', 'index.html', 'package.json'];

  const walk = (absPath: string) => {
    if (!fs.existsSync(absPath)) return;
    const stat = fs.statSync(absPath);
    if (stat.isDirectory()) {
      const base = path.basename(absPath);
      if (base === 'node_modules' || base === 'dist' || base === '.git') return;
      for (const entry of fs.readdirSync(absPath)) {
        walk(path.join(absPath, entry));
      }
      return;
    }
    if (TEXT_EXTENSIONS.has(path.extname(absPath).toLowerCase())) {
      results.push(absPath);
    }
  };

  for (const target of targets) {
    walk(path.resolve(rootDir, target));
  }
  return results;
}

function hasLoneSurrogateCodeUnit(str: string): boolean {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) {
        return true;
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function hasCesu8SurrogateBytes(buf: Uint8Array): boolean {
  for (let i = 0; i + 2 < buf.length; i += 1) {
    if (buf[i] === 0xed && buf[i + 1] >= 0xa0 && buf[i + 1] <= 0xbf) {
      return true;
    }
  }
  return false;
}

test('all source, API, SQL, and test files are valid strict UTF-8 without lone surrogates or CESU-8 bytes', () => {
  const rootDir = process.cwd();
  const files = collectTargetFiles(rootDir);
  assert.ok(files.length > 0, 'Expected source files to scan');

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const issues: string[] = [];

  for (const filePath of files) {
    const relPath = path.relative(rootDir, filePath);
    const rawBytes = fs.readFileSync(filePath);

    if (hasCesu8SurrogateBytes(rawBytes)) {
      issues.push(`${relPath}: contains CESU-8 surrogate byte sequence (0xED 0xA0..0xBF)`);
      continue;
    }

    let decoded = '';
    try {
      decoded = decoder.decode(rawBytes);
    } catch {
      issues.push(`${relPath}: failed strict UTF-8 decoding`);
      continue;
    }

    if (hasLoneSurrogateCodeUnit(decoded)) {
      issues.push(`${relPath}: contains unpaired UTF-16 surrogate code unit`);
    }
  }

  assert.deepEqual(issues, []);
});

test('src/services/accountingReport.ts encodes the money bag emoji as valid 4-byte UTF-8', () => {
  const filePath = path.resolve(process.cwd(), 'src/services/accountingReport.ts');
  const rawBytes = fs.readFileSync(filePath);
  const emojiBytes = Buffer.from('💰', 'utf8');
  assert.equal(emojiBytes.toString('hex'), 'f09f92b0');
  assert.ok(rawBytes.includes(emojiBytes), 'Expected valid 4-byte UTF-8 💰 in accountingReport.ts');
  assert.equal(hasCesu8SurrogateBytes(rawBytes), false);
});

test('check-utf8 --fix repairs 6-byte CESU-8 surrogate pairs into valid 4-byte UTF-8 without altering surrounding text', () => {
  // Build CESU-8 bytes for U+1F4B0 (💰): high surrogate 0xD83D -> ed a0 bd, low surrogate 0xDCB0 -> ed b2 b0
  const prefix = Buffer.from("export const label = 'សរុប ", 'utf8');
  const cesu8Emoji = Buffer.from([0xed, 0xa0, 0xbd, 0xed, 0xb2, 0xb0]);
  const suffix = Buffer.from(" ប្រាក់ខែ';\n", 'utf8');
  const corrupted = Buffer.concat([prefix, cesu8Emoji, suffix]);

  const repaired = repairCesu8Buffer(corrupted);
  assert.equal(repaired.fixedPairs, 1);
  assert.equal(repaired.buffer.toString('utf8'), "export const label = 'សរុប 💰 ប្រាក់ខែ';\n");
  assert.equal(hasCesu8SurrogateBytes(repaired.buffer), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-utf8-fix-'));
  try {
    const srcDir = path.join(tmpDir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    const sampleFile = path.join(srcDir, 'sample.ts');
    fs.writeFileSync(sampleFile, corrupted);

    const dryRun = checkAndFixUtf8Workspace({ rootDir: tmpDir, targets: ['src'], fix: false });
    assert.equal(dryRun.issues.length, 1);
    assert.equal(dryRun.fixedFiles.length, 0);

    const fixedRun = checkAndFixUtf8Workspace({ rootDir: tmpDir, targets: ['src'], fix: true });
    assert.equal(fixedRun.issues.length, 0);
    assert.equal(fixedRun.fixedFiles.length, 1);
    assert.equal(fixedRun.fixedFiles[0].fixedPairs, 1);
    assert.equal(fs.readFileSync(sampleFile, 'utf8'), "export const label = 'សរុប 💰 ប្រាក់ខែ';\n");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('scripts/check-env.mjs warns by default when Supabase public vars are missing and fails only when STRICT_ENV_CHECK=true', () => {
  const scriptPath = path.resolve(process.cwd(), 'scripts/check-env.mjs');
  const baseEnv = {
    ...process.env,
    VITE_SUPABASE_URL: '',
    VITE_SUPABASE_ANON_KEY: '',
  };

  // Default mode: exits 0 even if env vars are empty
  execFileSync(process.execPath, [scriptPath], {
    env: { ...baseEnv, STRICT_ENV_CHECK: '' },
    stdio: 'pipe',
  });

  // Strict mode: exits non-zero when env vars are empty
  let threw = false;
  try {
    execFileSync(process.execPath, [scriptPath], {
      env: { ...baseEnv, STRICT_ENV_CHECK: 'true' },
      stdio: 'pipe',
    });
  } catch {
    threw = true;
  }
  assert.equal(threw, true, 'Expected STRICT_ENV_CHECK=true to fail prebuild when env vars are missing');
});
