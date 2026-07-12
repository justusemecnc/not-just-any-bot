import type { Collection } from 'discord.js';
import type {
  SlashCommand,
  PrefixCommand,
  ContextMenuCommand,
  BotContext,
  ModuleDefinition,
} from './types.js';

export class CommandRegistry {
  slashCommands = new Map<string, SlashCommand>();
  prefixCommands = new Map<string, PrefixCommand>();
  contextMenus = new Map<string, ContextMenuCommand>();
  modules = new Map<string, ModuleDefinition>();

  registerModule(mod: ModuleDefinition): void {
    this.modules.set(mod.name, mod);
    for (const cmd of mod.slashCommands ?? []) {
      this.slashCommands.set(cmd.name, cmd);
    }
    for (const cmd of mod.prefixCommands ?? []) {
      this.prefixCommands.set(cmd.name, cmd);
      for (const alias of cmd.aliases ?? []) {
        this.prefixCommands.set(alias, cmd);
      }
    }
    for (const cmd of mod.contextMenus ?? []) {
      this.contextMenus.set(`${cmd.type}:${cmd.name}`, cmd);
    }
  }

  unregisterModule(name: string): void {
    const mod = this.modules.get(name);
    if (!mod) return;
    for (const cmd of mod.slashCommands ?? []) this.slashCommands.delete(cmd.name);
    for (const cmd of mod.prefixCommands ?? []) {
      this.prefixCommands.delete(cmd.name);
      for (const alias of cmd.aliases ?? []) this.prefixCommands.delete(alias);
    }
    for (const cmd of mod.contextMenus ?? []) {
      this.contextMenus.delete(`${cmd.type}:${cmd.name}`);
    }
    this.modules.delete(name);
  }

  getSlashCommands(): Collection<string, SlashCommand> {
    return this.slashCommands as unknown as Collection<string, SlashCommand>;
  }

  getEnabledSlashCommands(ctx: BotContext): SlashCommand[] {
    const modules = ctx.config.modules as Record<string, boolean>;
    return [...this.slashCommands.values()].filter((c) => modules[c.module] !== false);
  }

  getEnabledPrefixCommands(ctx: BotContext): PrefixCommand[] {
    const modules = ctx.config.modules as Record<string, boolean>;
    const seen = new Set<string>();
    const result: PrefixCommand[] = [];
    for (const cmd of this.prefixCommands.values()) {
      if (seen.has(cmd.name)) continue;
      seen.add(cmd.name);
      if (modules[cmd.module] !== false) result.push(cmd);
    }
    return result;
  }
}
