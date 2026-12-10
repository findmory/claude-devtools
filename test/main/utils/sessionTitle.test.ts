import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { analyzeSessionFileMetadata, readSessionTitleEntry } from '../../../src/main/utils/jsonl';
import {
  appendSessionTitle,
  MAX_SESSION_TITLE_LENGTH,
  normalizeSessionTitle,
} from '../../../src/main/utils/sessionTitle';

const SESSION = '11111111-2222-3333-4444-555555555555';

const userLine = JSON.stringify({
  type: 'user',
  uuid: 'u1',
  timestamp: '2026-01-01T00:00:00.000Z',
  message: { role: 'user', content: 'fix the login bug please' },
  isMeta: false,
});

describe('session titles', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'session-title-'));
    file = path.join(dir, `${SESSION}.jsonl`);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('readSessionTitleEntry', () => {
    it('reads the lines Claude Code writes for /rename and auto titles', () => {
      expect(readSessionTitleEntry({ type: 'custom-title', customTitle: ' Login fix ' })).toEqual({
        kind: 'custom',
        title: 'Login fix',
      });
      expect(readSessionTitleEntry({ type: 'ai-title', aiTitle: 'Fix login bug' })).toEqual({
        kind: 'ai',
        title: 'Fix login bug',
      });
    });

    it('ignores other lines and empty titles', () => {
      expect(readSessionTitleEntry({ type: 'user' })).toBeNull();
      expect(readSessionTitleEntry({ type: 'custom-title', customTitle: '  ' })).toBeNull();
      expect(readSessionTitleEntry(null)).toBeNull();
    });
  });

  describe('analyzeSessionFileMetadata', () => {
    it('keeps the last title of each kind', async () => {
      const lines = [
        userLine,
        JSON.stringify({ type: 'ai-title', aiTitle: 'Old auto', sessionId: SESSION }),
        JSON.stringify({ type: 'custom-title', customTitle: 'First name', sessionId: SESSION }),
        JSON.stringify({ type: 'ai-title', aiTitle: 'New auto', sessionId: SESSION }),
        JSON.stringify({ type: 'custom-title', customTitle: 'Second name', sessionId: SESSION }),
      ];
      fs.writeFileSync(file, `${lines.join('\n')}\n`);

      const meta = await analyzeSessionFileMetadata(file);
      expect(meta.customTitle).toBe('Second name');
      expect(meta.aiTitle).toBe('New auto');
      expect(meta.firstUserMessage?.text).toBe('fix the login bug please');
      expect(meta.messageCount).toBe(1);
    });

    it('has no titles when the file has none', async () => {
      fs.writeFileSync(file, `${userLine}\n`);
      const meta = await analyzeSessionFileMetadata(file);
      expect(meta.customTitle).toBeUndefined();
      expect(meta.aiTitle).toBeUndefined();
    });
  });

  describe('appendSessionTitle', () => {
    it('appends a custom-title line the metadata scan reads back', async () => {
      fs.writeFileSync(file, `${userLine}\n`);
      await appendSessionTitle(file, SESSION, 'Login fix');

      const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
      expect(lines).toHaveLength(2);
      expect(JSON.parse(lines[1])).toEqual({
        type: 'custom-title',
        customTitle: 'Login fix',
        sessionId: SESSION,
      });
      expect((await analyzeSessionFileMetadata(file)).customTitle).toBe('Login fix');
    });

    it('starts a new line when the file does not end with one', async () => {
      fs.writeFileSync(file, userLine);
      await appendSessionTitle(file, SESSION, 'Login fix');

      const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
      expect(lines).toHaveLength(2);
      expect(JSON.parse(lines[0]).type).toBe('user');
      expect(JSON.parse(lines[1]).customTitle).toBe('Login fix');
    });

    it('never creates a missing session file', async () => {
      await expect(appendSessionTitle(file, SESSION, 'Login fix')).rejects.toThrow();
      expect(fs.existsSync(file)).toBe(false);
    });
  });

  describe('normalizeSessionTitle', () => {
    it('trims and joins whitespace into one line', () => {
      expect(normalizeSessionTitle('  Login\n  fix  ')).toBe('Login fix');
    });

    it('rejects empty, too long, and non-string names', () => {
      expect(normalizeSessionTitle('   ')).toBeNull();
      expect(normalizeSessionTitle('x'.repeat(MAX_SESSION_TITLE_LENGTH + 1))).toBeNull();
      expect(normalizeSessionTitle(42)).toBeNull();
    });
  });
});
