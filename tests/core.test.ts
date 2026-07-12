import { describe, it, expect } from 'vitest';
import { validateConfig } from '../src/core/configValidator.js';
import { resolveColor, palette } from '../src/palette.js';
import { xpForLevel, levelFromXp, pickRandom, generateCaseId } from '../src/utils/helpers.js';
import { canRunCommand, isOwner, isModuleEnabled } from '../src/utils/permissions.js';

describe('configValidator', () => {
  it('validates minimal config', () => {
    const config = validateConfig({ id: 'test', prefix: '!' });
    expect(config.id).toBe('test');
    expect(config.language).toBe('en');
    expect(config.modules.admin).toBe(true);
  });

  it('rejects empty id', () => {
    expect(() => validateConfig({ id: '' })).toThrow();
  });
});

describe('palette', () => {
  it('resolves known colors', () => {
    expect(resolveColor('blue')).toBe(palette.blue);
  });

  it('falls back for unknown', () => {
    expect(resolveColor('notacolor')).toBe(palette.blue);
  });
});

describe('helpers', () => {
  it('calculates xp for level', () => {
    expect(xpForLevel(1)).toBeGreaterThan(0);
  });

  it('derives level from xp', () => {
    expect(levelFromXp(0)).toBe(0);
    expect(levelFromXp(1000)).toBeGreaterThan(0);
  });

  it('picks random items', () => {
    const result = pickRandom([1, 2, 3], 2);
    expect(result).toHaveLength(2);
  });

  it('generates case ids', () => {
    expect(generateCaseId()).toMatch(/^CASE-/);
  });
});

describe('permissions', () => {
  const config = validateConfig({
    id: 'test',
    owners: ['111'],
    maintenance: false,
    permissions: {
      userBlacklist: ['999'],
      disabledCommands: ['secret'],
      serverWhitelist: [],
      serverBlacklist: ['badguild'],
    },
  });

  it('checks owner', () => {
    expect(isOwner(config, '111')).toBe(true);
    expect(isOwner(config, '222')).toBe(false);
  });

  it('blocks blacklisted users', () => {
    expect(canRunCommand(config, { userId: '999', commandName: 'ping' })).toBe(false);
  });

  it('blocks disabled commands', () => {
    expect(canRunCommand(config, { userId: '111', commandName: 'secret' })).toBe(false);
  });

  it('checks module enabled', () => {
    expect(isModuleEnabled(config, 'admin')).toBe(true);
  });
});
