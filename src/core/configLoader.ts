import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import { config as loadEnv } from 'dotenv';
import { validateConfig, type BotConfig } from './configValidator.js';

loadEnv();

const CONFIGS_DIR = join(process.cwd(), 'configs');

export function loadBotConfig(botId: string): BotConfig {
  const configPath = join(CONFIGS_DIR, `${botId}.json`);
  if (!existsSync(configPath)) {
    throw new Error(`Config not found: configs/${botId}.json`);
  }
  const raw = JSON.parse(readFileSync(configPath, 'utf-8'));
  const config = validateConfig({ ...raw, id: botId });
  return config;
}

export function discoverBotIds(): string[] {
  if (!existsSync(CONFIGS_DIR)) return [];
  return readdirSync(CONFIGS_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'example.json')
    .map((f) => f.replace('.json', ''))
    .filter((id) => {
      try {
        const raw = JSON.parse(readFileSync(join(CONFIGS_DIR, `${id}.json`), 'utf-8'));
        const config = validateConfig({ ...raw, id });
        return config.enabled !== false;
      } catch {
        return false;
      }
    });
}

export function getBotToken(botId: string): string {
  const envKey = `BOT_${botId.toUpperCase().replace(/-/g, '_')}_TOKEN`;
  const token = process.env[envKey];
  if (!token) {
    throw new Error(`Missing token: set ${envKey} in .env`);
  }
  return token;
}

export function reloadBotConfig(botId: string): BotConfig {
  return loadBotConfig(botId);
}
