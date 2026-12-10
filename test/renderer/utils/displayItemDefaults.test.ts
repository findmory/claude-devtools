import { describe, expect, it } from 'vitest';

import {
  ALL_CLOSED,
  getDisplayItemDefaults,
  isDisplayItemOpen,
  isKeyOpenByDefault,
  isOpenByDefault,
  isToolOpenByDefault,
  OTHER_TOOLS,
} from '../../../src/renderer/utils/displayItemDefaults';

import type { AIGroupDisplayItem } from '../../../src/renderer/types/groups';

const OUTPUT_ONLY = { ...ALL_CLOSED, output: true };

function toolItem(name: string): AIGroupDisplayItem {
  return { type: 'tool', tool: { id: `id-${name}`, name, input: {} } } as AIGroupDisplayItem;
}
const output = { type: 'output', content: 'hi', timestamp: new Date() } as AIGroupDisplayItem;
const thinking = { type: 'thinking', content: 'hm', timestamp: new Date() } as AIGroupDisplayItem;

describe('displayItemDefaults', () => {
  it('reads the display settings, treating missing keys as closed', () => {
    expect(getDisplayItemDefaults(undefined)).toEqual(ALL_CLOSED);
    const defaults = getDisplayItemDefaults({ expandOutput: true, expandTools: ['Read'] });
    expect(defaults.output).toBe(true);
    expect(defaults.thinking).toBe(false);
    expect([...defaults.tools]).toEqual(['Read']);
  });

  it('opens tools by name, keeping Bash separate from other tools', () => {
    const defaults = { ...ALL_CLOSED, tools: new Set(['Read', 'Edit']) };
    expect(isToolOpenByDefault('Read', defaults)).toBe(true);
    expect(isToolOpenByDefault('Bash', defaults)).toBe(false);
    expect(isToolOpenByDefault('mcp__github__search', defaults)).toBe(false);
  });

  it('uses "other" for tools not listed in Settings, never for listed ones', () => {
    const defaults = { ...ALL_CLOSED, tools: new Set([OTHER_TOOLS]) };
    expect(isToolOpenByDefault('mcp__github__search', defaults)).toBe(true);
    expect(isToolOpenByDefault('Bash', defaults)).toBe(false);
  });

  it('maps items to their type default', () => {
    expect(isOpenByDefault(output, OUTPUT_ONLY)).toBe(true);
    expect(isOpenByDefault(thinking, OUTPUT_ONLY)).toBe(false);
    expect(isOpenByDefault(undefined, OUTPUT_ONLY)).toBe(false);
  });

  it('finds an item from its key by the trailing index', () => {
    const items = [output, toolItem('Bash'), toolItem('Read')];
    const defaults = { ...ALL_CLOSED, tools: new Set(['Read']) };
    expect(isKeyOpenByDefault('tool-id-Read-2', items, defaults)).toBe(true);
    expect(isKeyOpenByDefault('tool-id-Bash-1', items, defaults)).toBe(false);
    expect(isKeyOpenByDefault('output-0', items, OUTPUT_ONLY)).toBe(true);
    expect(isKeyOpenByDefault('output-9', items, OUTPUT_ONLY)).toBe(false);
  });

  it('opens an item when its default and its toggle disagree', () => {
    const none = new Set<string>();
    const toggled = new Set(['output-0', 'tool-id-Bash-1']);
    expect(isDisplayItemOpen('output-0', output, none, OUTPUT_ONLY)).toBe(true);
    expect(isDisplayItemOpen('output-0', output, toggled, OUTPUT_ONLY)).toBe(false);
    expect(isDisplayItemOpen('tool-id-Bash-1', toolItem('Bash'), none, OUTPUT_ONLY)).toBe(false);
    expect(isDisplayItemOpen('tool-id-Bash-1', toolItem('Bash'), toggled, OUTPUT_ONLY)).toBe(true);
  });
});
