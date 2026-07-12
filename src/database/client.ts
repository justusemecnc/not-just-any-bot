import Database from 'better-sqlite3';
import { mkdirSync, existsSync } from 'fs';
import { dirname } from 'path';
import type { BotConfig } from '../core/configValidator.js';

let db: Database.Database | null = null;

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY, name TEXT UNIQUE, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS mod_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT UNIQUE, guild_id TEXT, user_id TEXT, moderator_id TEXT,
    action TEXT, reason TEXT, duration INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, user_id TEXT,
    moderator_id TEXT, reason TEXT, points INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS mod_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, user_id TEXT,
    moderator_id TEXT, note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT UNIQUE,
    user_id TEXT, claimed_by TEXT, department TEXT, priority TEXT DEFAULT 'normal',
    status TEXT DEFAULT 'open', created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS giveaways (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT, message_id TEXT,
    prize TEXT, winners_count INTEGER, ends_at TEXT, ended INTEGER DEFAULT 0,
    requirements TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS giveaway_entries (
    giveaway_id INTEGER, user_id TEXT, bonus INTEGER DEFAULT 0,
    PRIMARY KEY (giveaway_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS levels (
    guild_id TEXT, user_id TEXT, xp INTEGER DEFAULT 0, level INTEGER DEFAULT 0,
    prestige INTEGER DEFAULT 0, PRIMARY KEY (guild_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS economy (
    guild_id TEXT, user_id TEXT, wallet INTEGER DEFAULT 0, bank INTEGER DEFAULT 0,
    last_daily TEXT, last_weekly TEXT, last_monthly TEXT,
    PRIMARY KEY (guild_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, user_id TEXT,
    item_id TEXT, quantity INTEGER DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, channel_id TEXT,
    message TEXT, remind_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS afk (
    user_id TEXT PRIMARY KEY, guild_id TEXT, reason TEXT, since TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS polls (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT,
    message_id TEXT, question TEXT, options TEXT, ends_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, user_id TEXT,
    content TEXT, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS reaction_roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT,
    message_id TEXT, type TEXT, config TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS welcome_config (
    guild_id TEXT PRIMARY KEY, config TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS log_channels (
    guild_id TEXT, event_type TEXT, channel_id TEXT, PRIMARY KEY (guild_id, event_type)
  )`,
  `CREATE TABLE IF NOT EXISTS counter_channels (
    guild_id TEXT, channel_id TEXT, template TEXT, type TEXT DEFAULT 'members',
    PRIMARY KEY (guild_id, channel_id)
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_config (
    guild_id TEXT PRIMARY KEY, config TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS ticket_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, message TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS verify_config (
    guild_id TEXT PRIMARY KEY, config TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS counting_channels (
    guild_id TEXT, channel_id TEXT, next_number INTEGER DEFAULT 1,
    last_user_id TEXT, last_count_at TEXT, last_by_bot INTEGER DEFAULT 0,
    timeout_minutes INTEGER DEFAULT 5,
    PRIMARY KEY (guild_id, channel_id)
  )`,
  `ALTER TABLE tickets ADD COLUMN rating INTEGER`,
  `ALTER TABLE tickets ADD COLUMN closed_at TEXT`,
];

export function initDatabase(config: BotConfig): Database.Database {
  if (config.database.driver === 'postgres') {
    // PG stub — SQLite is the default workhorse for now
    throw new Error('PostgreSQL driver not yet wired. Use sqlite in config.');
  }

  const dbPath = config.database.path;
  const dir = dirname(dbPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // migrations table might not exist on first boot — don't panic
  let applied = new Set<string>();
  try {
    applied = new Set(
      db.prepare('SELECT name FROM migrations').all().map((r) => (r as { name: string }).name),
    );
  } catch {
    applied = new Set();
  }

  for (const sql of MIGRATIONS) {
    const name = sql.slice(0, 60);
    if (!applied.has(name)) {
      try {
        db.exec(sql);
        db.prepare('INSERT OR IGNORE INTO migrations (name) VALUES (?)').run(name);
      } catch (err) {
        // ALTER TABLE whines if column already exists — safe to ignore
        if (!sql.startsWith('ALTER TABLE')) throw err;
        db.prepare('INSERT OR IGNORE INTO migrations (name) VALUES (?)').run(name);
      }
    }
  }

  return db;
}

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialized');
  return db;
}

export function closeDatabase(): void {
  db?.close();
  db = null;
}

export function backupDatabase(_path: string, dest: string): void {
  const database = getDb();
  database.backup(dest);
}
