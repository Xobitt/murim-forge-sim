import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const ENGINE_DIR = path.join(ROOT, 'src', 'core', 'engine');
const ACTIONS_DIR = path.join(ROOT, 'src', 'core', 'actions');

function readTsFiles(dir: string): { file: string; content: string }[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
    .map((f) => ({
      file: f,
      content: fs.readFileSync(path.join(dir, f), 'utf8'),
    }));
}

describe('Engine & Service Boundary Purity', () => {
  it('src/core/engine/* has zero React, DOM, browser global, Audio, or services/local dependencies', () => {
    const files = readTsFiles(ENGINE_DIR);
    expect(files.length).toBeGreaterThanOrEqual(6);

    const forbiddenImports = [
      /from\s+['"]react['"]/,
      /from\s+['"]react-dom/,
      /from\s+['"][^'"]*services\/local/,
    ];
    const forbiddenGlobals = [
      /\bwindow\./,
      /\bdocument\./,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bnew\s+Audio\s*\(/,
    ];

    for (const { file, content } of files) {
      for (const rx of forbiddenImports) {
        expect(content, `${file} must not match forbidden import ${rx}`).not.toMatch(rx);
      }
      for (const rx of forbiddenGlobals) {
        expect(content, `${file} must not access browser global ${rx}`).not.toMatch(rx);
      }
    }
  });

  it('src/core/actions/* never imports services/local directly (must use services.* registry)', () => {
    const files = readTsFiles(ACTIONS_DIR);
    expect(files.length).toBeGreaterThanOrEqual(6);

    for (const { file, content } of files) {
      expect(content, `${file} must not bypass services registry`).not.toMatch(/services\/local/);
    }
  });
});
