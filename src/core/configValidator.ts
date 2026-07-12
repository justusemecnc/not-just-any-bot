import { z } from 'zod';

const moduleFlags = z.object({
  admin: z.boolean().default(true),
  moderation: z.boolean().default(true),
  logging: z.boolean().default(true),
  welcome: z.boolean().default(true),
  reactionRoles: z.boolean().default(true),
  utility: z.boolean().default(true),
  tickets: z.boolean().default(true),
  giveaways: z.boolean().default(true),
  levels: z.boolean().default(true),
  economy: z.boolean().default(true),
  games: z.boolean().default(true),
  fun: z.boolean().default(true),
  music: z.boolean().default(true),
  developer: z.boolean().default(true),
  counters: z.boolean().default(true),
  messaging: z.boolean().default(true),
  verification: z.boolean().default(true),
  counting: z.boolean().default(true),
});

const permissionsSchema = z.object({
  serverWhitelist: z.array(z.string()).default([]),
  serverBlacklist: z.array(z.string()).default([]),
  userBlacklist: z.array(z.string()).default([]),
  channelRestrictions: z.record(z.array(z.string())).default({}),
  categoryRestrictions: z.record(z.array(z.string())).default({}),
  rolePermissions: z.record(z.array(z.string())).default({}),
  userPermissions: z.record(z.array(z.string())).default({}),
  disabledCommands: z.array(z.string()).default([]),
  disabledModules: z.array(z.string()).default([]),
});

const databaseSchema = z.discriminatedUnion('driver', [
  z.object({
    driver: z.literal('sqlite'),
    path: z.string(),
  }),
  z.object({
    driver: z.literal('postgres'),
    url: z.string().optional(),
    schema: z.string().default('public'),
  }),
]);

export const botConfigSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean().default(true),
  prefix: z.string().min(1).max(5).default('!'),
  language: z.enum(['en', 'ja']).default('en'),
  timezone: z.string().default('UTC'),
  colors: z.record(z.string()).default({
    primary: 'blue',
    success: 'green',
    warning: 'yellow',
    error: 'red',
    info: 'cyan',
  }),
  owners: z.array(z.string()).default([]),
  admins: z.array(z.string()).default([]),
  activity: z
    .object({
      type: z.enum(['Playing', 'Streaming', 'Listening', 'Watching', 'Competing']).default('Playing'),
      text: z.string().default(''),
      url: z.string().url().optional(),
      refreshMs: z.number().min(10_000).max(3_600_000).default(60_000),
    })
    .default({ type: 'Playing', text: '', refreshMs: 60_000 }),
  status: z.enum(['online', 'idle', 'dnd', 'invisible']).default('online'),
  modules: moduleFlags.default({}),
  permissions: permissionsSchema.default({}),
  database: databaseSchema.default({ driver: 'sqlite', path: 'data/bot.db' }),
  python: z
    .object({
      enabled: z.boolean().default(false),
      url: z.string().default('http://127.0.0.1:8787'),
    })
    .default({}),
  lavalink: z
    .object({
      host: z.string().default('localhost'),
      port: z.number().default(2333),
      password: z.string().default('youshallnotpass'),
    })
    .default({}),
  logging: z
    .object({
      level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
      channelId: z.string().nullable().default(null),
    })
    .default({}),
  maintenance: z.boolean().default(false),
  cooldowns: z.record(z.number()).default({}),
  commands: z
    .object({
      slashOnly: z.boolean().default(true),
      groupByModule: z.boolean().default(true),
      guildIds: z.array(z.string()).default([]),
    })
    .default({ slashOnly: true, groupByModule: true, guildIds: [] }),
});

export type BotConfig = z.infer<typeof botConfigSchema>;
export type ModuleFlags = z.infer<typeof moduleFlags>;

export function validateConfig(raw: unknown): BotConfig {
  return botConfigSchema.parse(raw);
}
