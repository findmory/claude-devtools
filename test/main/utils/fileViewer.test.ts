/**
 * Tests for the file viewer's main-process reads.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  checkViewable,
  checkViewableMany,
  MAX_VIEWABLE_BYTES,
  readTextFile,
  resolveViewerPath,
} from '../../../src/main/utils/fileViewer';
import { setClaudeBasePathOverride } from '../../../src/main/utils/pathDecoder';

describe('fileViewer', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-project-'));
    setClaudeBasePathOverride(path.join(projectRoot, 'no-claude-here'));
    fs.mkdirSync(path.join(projectRoot, 'src'));
    fs.writeFileSync(path.join(projectRoot, 'notes.md'), '# Notes\n\nHello');
    fs.writeFileSync(path.join(projectRoot, 'src', 'a.ts'), 'export const a = 1;\n');
  });

  afterEach(() => {
    setClaudeBasePathOverride(null);
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  describe('resolveViewerPath', () => {
    it('resolves relative paths against the project root', () => {
      expect(resolveViewerPath('docs/x.md', '/p')).toBe(path.resolve('/p/docs/x.md'));
    });

    it('expands ~', () => {
      expect(resolveViewerPath('~/x.md', null)).toBe(path.join(os.homedir(), 'x.md'));
    });

    it('keeps absolute paths', () => {
      expect(resolveViewerPath('/a/b.md', '/p')).toBe(path.resolve('/a/b.md'));
    });

    it('returns null for a relative path without a project root', () => {
      expect(resolveViewerPath('docs/x.md', null)).toBeNull();
    });
  });

  describe('checkViewable', () => {
    it('accepts markdown with kind markdown', async () => {
      expect(await checkViewable('notes.md', projectRoot)).toEqual({
        viewable: true,
        resolvedPath: path.join(projectRoot, 'notes.md'),
        kind: 'markdown',
      });
    });

    it('accepts code with kind text', async () => {
      const result = await checkViewable(path.join(projectRoot, 'src', 'a.ts'), projectRoot);
      expect(result.viewable).toBe(true);
      expect(result.kind).toBe('text');
    });

    it('refuses binary content', async () => {
      fs.writeFileSync(path.join(projectRoot, 'blob.dat'), Buffer.from([0x00, 0x01, 0x02]));
      expect(await checkViewable('blob.dat', projectRoot)).toEqual({ viewable: false });
    });

    it('refuses image extensions even when the bytes look like text', async () => {
      fs.writeFileSync(path.join(projectRoot, 'fake.png'), 'not really a png');
      expect(await checkViewable('fake.png', projectRoot)).toEqual({ viewable: false });
    });

    it('refuses missing files, folders, and paths outside the allowed roots', async () => {
      expect((await checkViewable('nope.md', projectRoot)).viewable).toBe(false);
      expect((await checkViewable('src', projectRoot)).viewable).toBe(false);
      expect((await checkViewable('/etc/hosts', projectRoot)).viewable).toBe(false);
    });

    it('refuses files over the size limit', async () => {
      fs.writeFileSync(path.join(projectRoot, 'big.txt'), 'a'.repeat(MAX_VIEWABLE_BYTES + 1));
      expect((await checkViewable('big.txt', projectRoot)).viewable).toBe(false);
    });
  });

  describe('checkViewableMany', () => {
    it('answers every path, keyed as given', async () => {
      const result = await checkViewableMany(['notes.md', 'nope.md'], projectRoot);
      expect(result['notes.md'].viewable).toBe(true);
      expect(result['nope.md'].viewable).toBe(false);
    });
  });

  describe('readTextFile', () => {
    it('reads markdown', async () => {
      const result = await readTextFile('notes.md', projectRoot);
      expect(result).toMatchObject({ ok: true, content: '# Notes\n\nHello', kind: 'markdown' });
    });

    it('reports missing, too-large, binary, and denied', async () => {
      fs.writeFileSync(path.join(projectRoot, 'big.txt'), 'a'.repeat(MAX_VIEWABLE_BYTES + 1));
      fs.writeFileSync(path.join(projectRoot, 'blob.dat'), Buffer.from([0x00, 0x01]));
      expect(await readTextFile('nope.md', projectRoot)).toEqual({ ok: false, reason: 'missing' });
      expect(await readTextFile('big.txt', projectRoot)).toEqual({ ok: false, reason: 'too-large' });
      expect(await readTextFile('blob.dat', projectRoot)).toEqual({ ok: false, reason: 'binary' });
      expect(await readTextFile('/etc/hosts', projectRoot)).toEqual({ ok: false, reason: 'denied' });
    });
  });
});
