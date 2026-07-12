import type {
  ChatInputCommandInteraction,
  Message,
  ContextMenuCommandInteraction,
  Client,
  AutocompleteInteraction,
} from 'discord.js';
import type { BotConfig } from '../core/configValidator.js';
import type { CommandRegistry } from './registry.js';

export interface BotContext {
  client: Client;
  config: BotConfig;
  colors: Record<string, number>;
  startedAt: number;
  registry?: CommandRegistry;
  reloadModules?: () => Promise<void>;
  reloadCommands?: () => Promise<void>;
}

export interface SlashCommand {
  name: string;
  description: string;
  module: string;
  options?: object[];
  guildOnly?: boolean;
  ownerOnly?: boolean;
  permission?: string;
  cooldown?: number;
  execute: (ctx: BotContext, interaction: ChatInputCommandInteraction) => Promise<void>;
  autocomplete?: (ctx: BotContext, interaction: AutocompleteInteraction) => Promise<void>;
}

export interface PrefixCommand {
  name: string;
  aliases?: string[];
  module: string;
  description: string;
  guildOnly?: boolean;
  ownerOnly?: boolean;
  permission?: string;
  cooldown?: number;
  execute: (ctx: BotContext, message: Message, args: string[]) => Promise<void>;
}

export interface ContextMenuCommand {
  name: string;
  type: 'user' | 'message';
  module: string;
  ownerOnly?: boolean;
  permission?: string;
  execute: (
    ctx: BotContext,
    interaction: ContextMenuCommandInteraction,
  ) => Promise<void>;
}

export interface ModuleDefinition {
  name: string;
  description: string;
  slashCommands?: SlashCommand[];
  prefixCommands?: PrefixCommand[];
  contextMenus?: ContextMenuCommand[];
  registerEvents?: (ctx: BotContext) => void;
  onLoad?: (ctx: BotContext) => void | Promise<void>;
  onUnload?: () => void | Promise<void>;
}

export interface Plugin extends ModuleDefinition {
  version: string;
  author: string;
}
