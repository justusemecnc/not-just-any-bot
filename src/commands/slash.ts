import { REST, Routes } from 'discord.js';
import type { BotContext, SlashCommand } from './types.js';
import type { CommandRegistry } from './registry.js';
import { toSlashName } from '../utils/slashNames.js';

type ApiOption = Record<string, unknown>;

const MODULE_DESCRIPTIONS: Record<string, string> = {
  admin: 'Bot admin and status',
  moderation: 'Moderation and server safety',
  logging: 'Server event logging',
  welcome: 'Welcome and goodbye setup',
  reactionRoles: 'Reaction and button roles',
  utility: 'Info and utility tools',
  tickets: 'Support ticket system',
  giveaways: 'Giveaway management',
  levels: 'XP and leveling',
  economy: 'Server economy',
  games: 'Mini games',
  fun: 'Fun and random commands',
  music: 'Music playback',
  developer: 'Bot developer tools',
  counters: 'Member and stat counters',
  messaging: 'Send messages and embeds',
  verification: 'Verification and auto-roles',
};

// Discord throws a tantrum if any option is missing a description. Fill gaps here.
function normalizeOptions(options?: ApiOption[]): ApiOption[] | undefined {
  if (!options?.length) return undefined;
  return options.map((opt) => {
    const name = String(opt.name ?? 'option');
    const normalized: ApiOption = {
      ...opt,
      description: opt.description ?? name.replace(/_/g, ' '),
    };
    if (Array.isArray(opt.options)) {
      normalized.options = normalizeOptions(opt.options as ApiOption[]);
    }
    return normalized;
  });
}

function buildFlatCommands(ctx: BotContext, registry: CommandRegistry) {
  return registry.getEnabledSlashCommands(ctx).map((cmd) => ({
    name: toSlashName(cmd.name),
    description: cmd.description,
    options: normalizeOptions(cmd.options as ApiOption[] | undefined),
  }));
}

function buildGroupedCommands(ctx: BotContext, registry: CommandRegistry) {
  const byModule = new Map<string, SlashCommand[]>();
  for (const cmd of registry.getEnabledSlashCommands(ctx)) {
    if (!byModule.has(cmd.module)) byModule.set(cmd.module, []);
    byModule.get(cmd.module)!.push(cmd);
  }

  return [...byModule.entries()].map(([module, cmds]) => ({
    name: toSlashName(module),
    description: MODULE_DESCRIPTIONS[module] ?? `${module} commands`,
    options: cmds.map((cmd) => ({
      type: 1,
      name: toSlashName(cmd.name),
      description: cmd.description.slice(0, 100),
      options: normalizeOptions(cmd.options as ApiOption[] | undefined),
    })),
  }));
}

async function clearGlobalCommands(rest: REST, appId: string): Promise<void> {
  await rest.put(Routes.applicationCommands(appId), { body: [] });
}

export async function syncSlashCommands(
  ctx: BotContext,
  registry: CommandRegistry,
  guildId?: string,
): Promise<number> {
  const grouped = ctx.config.commands?.groupByModule !== false;
  const commands = grouped ? buildGroupedCommands(ctx, registry) : buildFlatCommands(ctx, registry);

  const contextMenus = [...registry.contextMenus.values()]
    .filter((c) => (ctx.config.modules as Record<string, boolean>)[c.module] !== false)
    .map((cmd) => ({
      name: cmd.name,
      type: cmd.type === 'user' ? 2 : 3,
    }));

  const body = [...commands, ...contextMenus];
  const rest = new REST({ version: '10' }).setToken(ctx.client.token!);
  const appId = ctx.client.user!.id;

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(appId, guildId), { body });
    // Wipe globals so guild commands don't show up twice
    await clearGlobalCommands(rest, appId);
  } else {
    await rest.put(Routes.applicationCommands(appId), { body });
  }

  return body.length;
}

export async function syncAllSlashCommands(
  ctx: BotContext,
  registry: CommandRegistry,
): Promise<void> {
  await ctx.client.guilds.fetch();

  const configured = ctx.config.commands?.guildIds ?? [];
  const guildIds = configured.length > 0 ? configured : [...ctx.client.guilds.cache.keys()];

  if (guildIds.length === 0) {
    console.warn(`[${ctx.config.id}] no guilds to sync slash commands — invite the bot to a server first`);
    return;
  }

  const grouped = ctx.config.commands?.groupByModule !== false;
  const subCount = registry.getEnabledSlashCommands(ctx).length;
  for (const guildId of guildIds) {
    const synced = await syncSlashCommands(ctx, registry, guildId);
    console.log(
      `[${ctx.config.id}] synced ${synced} slash entries (${subCount} commands, grouped: ${grouped}) to guild ${guildId}`,
    );
  }
}
