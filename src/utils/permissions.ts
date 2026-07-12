import type { BotConfig } from '../core/configValidator.js';

export interface CommandContext {
  userId: string;
  guildId?: string;
  channelId?: string;
  categoryId?: string;
  memberRoles?: string[];
  commandName: string;
}

export function canRunCommand(config: BotConfig, ctx: CommandContext): boolean {
  if (config.maintenance && !config.owners.includes(ctx.userId)) return false;
  if (config.permissions.userBlacklist.includes(ctx.userId)) return false;
  if (config.permissions.disabledCommands.includes(ctx.commandName)) return false;

  if (ctx.guildId) {
    const wl = config.permissions.serverWhitelist;
    if (wl.length > 0 && !wl.includes(ctx.guildId)) return false;
    if (config.permissions.serverBlacklist.includes(ctx.guildId)) return false;

    if (ctx.channelId) {
      for (const [cmd, channels] of Object.entries(config.permissions.channelRestrictions)) {
        if (cmd === ctx.commandName && channels.length > 0 && !channels.includes(ctx.channelId)) {
          return false;
        }
      }
    }

    if (ctx.categoryId) {
      for (const [cmd, categories] of Object.entries(config.permissions.categoryRestrictions)) {
        if (cmd === ctx.commandName && categories.length > 0 && !categories.includes(ctx.categoryId)) {
          return false;
        }
      }
    }
  }

  return true;
}

export function isOwner(config: BotConfig, userId: string): boolean {
  return config.owners.includes(userId);
}

export function isAdmin(config: BotConfig, userId: string): boolean {
  return config.owners.includes(userId) || config.admins.includes(userId);
}

export function hasPermission(
  config: BotConfig,
  ctx: CommandContext,
  node: string,
): boolean {
  if (isOwner(config, ctx.userId)) return true;

  const userPerms = config.permissions.userPermissions[ctx.userId];
  if (userPerms?.includes(node) || userPerms?.includes('*')) return true;

  if (ctx.memberRoles) {
    for (const roleId of ctx.memberRoles) {
      const rolePerms = config.permissions.rolePermissions[roleId];
      if (rolePerms?.includes(node) || rolePerms?.includes('*')) return true;
    }
  }

  return false;
}

export function isModuleEnabled(config: BotConfig, module: string): boolean {
  if (config.permissions.disabledModules.includes(module)) return false;
  const modules = config.modules as Record<string, boolean>;
  return modules[module] ?? false;
}
