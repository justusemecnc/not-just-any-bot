import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

type Lang = 'en' | 'ja';
const cache = new Map<Lang, Record<string, unknown>>();

function loadLang(lang: Lang): Record<string, unknown> {
  if (cache.has(lang)) return cache.get(lang)!;
  const path = join(__dirname, `${lang}.json`);
  const data = JSON.parse(readFileSync(path, 'utf-8'));
  cache.set(lang, data);
  return data;
}

export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const data = loadLang(lang);
  const parts = key.split('.');
  let current: unknown = data;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  if (typeof current !== 'string') return key;
  if (!vars) return current;
  return current.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

export function clearI18nCache(): void {
  cache.clear();
}
