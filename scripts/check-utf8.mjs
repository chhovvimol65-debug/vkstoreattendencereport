import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const TEXT_EXTENSIONS = new Set([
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

export const DEFAULT_TARGETS = [
  'src',
  'api',
  'supabase',
  'tests',
  'scripts',
  'docs',
  'server.ts',
  'index.html',
  'package.json',
  'vercel.json',
  'README.md',
];

export function collectTargetFiles(rootDir, targets = DEFAULT_TARGETS) {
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

  for (const target of targets) {
    walk(path.resolve(rootDir, target));
  }
  return results;
}

export function hasCesu8SurrogateBytes(buf) {
  for (let i = 0; i + 2 < buf.length; i += 1) {
    if (
      buf[i] === 0xed &&
      buf[i + 1] >= 0xa0 &&
      buf[i + 1] <= 0xbf &&
      buf[i + 2] >= 0x80 &&
      buf[i + 2] <= 0xbf
    ) {
      return true;
    }
    if (buf[i] === 0xed && buf[i + 1] >= 0xa0 && buf[i + 1] <= 0xbf) {
      return true;
    }
  }
  return false;
}

export function hasLoneSurrogateCodeUnit(str) {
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

function isCesu8HighSurrogate(buf, offset) {
  return (
    offset + 2 < buf.length &&
    buf[offset] === 0xed &&
    buf[offset + 1] >= 0xa0 &&
    buf[offset + 1] <= 0xaf &&
    buf[offset + 2] >= 0x80 &&
    buf[offset + 2] <= 0xbf
  );
}

function isCesu8LowSurrogate(buf, offset) {
  return (
    offset + 2 < buf.length &&
    buf[offset] === 0xed &&
    buf[offset + 1] >= 0xb0 &&
    buf[offset + 1] <= 0xbf &&
    buf[offset + 2] >= 0x80 &&
    buf[offset + 2] <= 0xbf
  );
}

function decodeCesu8SurrogateUnit(buf, offset) {
  return 0xd000 | ((buf[offset + 1] & 0x3f) << 6) | (buf[offset + 2] & 0x3f);
}

/**
 * Losslessly converts 6-byte CESU-8 surrogate pairs (0xED 0xA0..0xAF 0x80..0xBF +
 * 0xED 0xB0..0xBF 0x80..0xBF) into canonical 4-byte UTF-8 sequences.
 */
export function repairCesu8Buffer(rawBytes) {
  const out = [];
  let fixedPairs = 0;

  for (let i = 0; i < rawBytes.length; ) {
    if (isCesu8HighSurrogate(rawBytes, i) && isCesu8LowSurrogate(rawBytes, i + 3)) {
      const hi = decodeCesu8SurrogateUnit(rawBytes, i);
      const lo = decodeCesu8SurrogateUnit(rawBytes, i + 3);
      const codePoint = 0x10000 + ((hi - 0xd800) << 10) + (lo - 0xdc00);
      const utf8Bytes = Buffer.from(String.fromCodePoint(codePoint), 'utf8');
      for (const byte of utf8Bytes) {
        out.push(byte);
      }
      fixedPairs += 1;
      i += 6;
      continue;
    }

    out.push(rawBytes[i]);
    i += 1;
  }

  return {
    buffer: Buffer.from(out),
    fixedPairs,
  };
}

export function checkAndFixUtf8Workspace({
  rootDir = process.cwd(),
  targets = DEFAULT_TARGETS,
  fix = false,
} = {}) {
  const files = collectTargetFiles(rootDir, targets);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const issues = [];
  const fixedFiles = [];

  for (const filePath of files) {
    const relPath = path.relative(rootDir, filePath);
    let rawBytes = fs.readFileSync(filePath);

    if (fix && hasCesu8SurrogateBytes(rawBytes)) {
      const repaired = repairCesu8Buffer(rawBytes);
      if (repaired.fixedPairs > 0 && !repaired.buffer.equals(rawBytes)) {
        fs.writeFileSync(filePath, repaired.buffer);
        rawBytes = repaired.buffer;
        fixedFiles.push({ path: relPath, fixedPairs: repaired.fixedPairs });
      }
    }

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

  return {
    scannedCount: files.length,
    fixedFiles,
    issues,
  };
}

function main() {
  const fix = process.argv.includes('--fix');
  const result = checkAndFixUtf8Workspace({
    rootDir: process.cwd(),
    fix,
  });

  if (result.fixedFiles.length > 0) {
    for (const item of result.fixedFiles) {
      console.log(
        `[check:utf8] Fixed ${item.fixedPairs} CESU-8 surrogate pair(s) in ${item.path}`
      );
    }
  }

  if (result.issues.length > 0) {
    console.error('[check:utf8] Invalid UTF-8 encoding detected:\n' + result.issues.join('\n'));
    process.exit(1);
  }

  console.log(`[check:utf8] Verified ${result.scannedCount} files are valid strict UTF-8.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
