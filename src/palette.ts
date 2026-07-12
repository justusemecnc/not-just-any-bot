export const palette = {
  blue: 0x5865f2,
  green: 0x57f287,
  yellow: 0xfee75c,
  red: 0xed4245,
  cyan: 0x00b0f4,
  purple: 0x9b59b6,
  orange: 0xe67e22,
  pink: 0xeb459e,
  white: 0xffffff,
  dark: 0x2b2d31,
} as const;

export type PaletteKey = keyof typeof palette;

export function resolveColor(key: string, fallback: PaletteKey = 'blue'): number {
  if (key in palette) return palette[key as PaletteKey];
  return palette[fallback];
}

export function resolveColors(
  config: Record<string, string>,
): Record<string, number> {
  const resolved: Record<string, number> = {};
  for (const [name, key] of Object.entries(config)) {
    resolved[name] = resolveColor(key);
  }
  return resolved;
}
