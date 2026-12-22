import fs from 'node:fs';
import path from 'node:path';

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

const TARGETS = [
  'src',
  'api',
  'supabase',
  'tests',
  'scripts',
  'server.ts',
  'index.html',
  'package.json',
];

function collectTargetFiles(rootDir) {
  const results = [];

  const walk = (absPath) => {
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

  for (const target of TARGETS) {
    walk(path.resolve(rootDir, target));
  }
  return results;
}

function hasCesu8SurrogateBytes(buf) {
  for (let i = 0; i + 2 < buf.length; i += 1) {
    if (buf[i] === 0xed && buf[i + 1] >= 0xa0 && buf[i + 1] <= 0xbf) {
      return true;
    }
  }
  return false;
}

function hasLoneSurrogateCodeUnit(str) {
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

function main() {
  const rootDir = process.cwd();
  const files = collectTargetFiles(rootDir);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const issues = [];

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

  if (issues.length > 0) {
    console.error('[check:utf8] Invalid UTF-8 encoding detected:\n' + issues.join('\n'));
    process.exit(1);
  }

  console.log(`[check:utf8] Verified ${files.length} files are valid strict UTF-8.`);
}

main();
