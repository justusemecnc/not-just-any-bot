import type {
  ChatInputCommandInteraction,
  Message,
  ContextMenuCommandInteraction,
  AutocompleteInteraction,
} from 'discord.js';
import { t } from '../i18n/index.js';
import { canRunCommand, hasPermission, isOwner, isModuleEnabled } from '../utils/permissions.js';
import { CooldownManager } from '../utils/cooldowns.js';
import type { CommandRegistry } from './registry.js';
import type { BotContext } from './types.js';
import { moduleMatchesSlash, toSlashName } from '../utils/slashNames.js';

export class CommandRouter {
  private cooldowns = new CooldownManager();

  constructor(private registry: CommandRegistry) {}

  async handleSlash(ctx: BotContext, interaction: ChatInputCommandInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand(false);
    const cmd = sub
      ? [...this.registry.slashCommands.values()].find(
          (c) => moduleMatchesSlash(c.module, interaction.commandName) && toSlashName(c.name) === sub,
        )
      : this.registry.slashCommands.get(interaction.commandName)
        ?? [...this.registry.slashCommands.values()].find((c) => toSlashName(c.name) === interaction.commandName);
    if (!cmd) return;

    if (!isModuleEnabled(ctx.config, cmd.module)) {
      await interaction.reply({ content: t(ctx.config.language, 'common.error'), ephemeral: true });
      return;
    }

    const cmdCtx = this._buildContext(ctx, interaction.user.id, interaction.guildId, interaction.channelId, interaction);
    if (!this._checkAccess(ctx, cmdCtx, cmd.ownerOnly, cmd.permission, cmd.guildOnly)) {
      await interaction.reply({
        content: t(ctx.config.language, 'common.noPermission'),
        ephemeral: true,
      });
      return;
    }

    if (!canRunCommand(ctx.config, { ...cmdCtx, commandName: cmd.name })) {
      await interaction.reply({
        content: ctx.config.maintenance
          ? t(ctx.config.language, 'common.maintenance')
          : t(ctx.config.language, 'common.noPermission'),
        ephemeral: true,
      });
      return;
    }

    const cdKey = `${cmd.name}:${interaction.user.id}`;
    const cdSecs = cmd.cooldown ?? ctx.config.cooldowns[cmd.name] ?? 0;
    if (cdSecs > 0 && this.cooldowns.isOnCooldown(cdKey)) {
      await interaction.reply({
        content: t(ctx.config.language, 'common.cooldown', {
          seconds: this.cooldowns.getRemaining(cdKey),
        }),
        ephemeral: true,
      });
      return;
    }

    try {
      await cmd.execute(ctx, interaction);
      if (cdSecs > 0) this.cooldowns.set(cdKey, cdSecs);
    } catch (err) {
      console.error(`[${ctx.config.id}] slash ${cmd.name} failed:`, err);
      const msg = t(ctx.config.language, 'common.error');
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: msg, ephemeral: true });
      } else {
        await interaction.reply({ content: msg, ephemeral: true });
      }
    }
  }

  async handlePrefix(ctx: BotContext, message: Message): Promise<void> {
    if (message.author.bot || !message.content.startsWith(ctx.config.prefix)) return;

    const args = message.content.slice(ctx.config.prefix.length).trim().split(/\s+/);
    const name = args.shift()?.toLowerCase();
    if (!name) return;

    const command = this.registry.prefixCommands.get(name);
    if (!command) return;

    if (!isModuleEnabled(ctx.config, command.module)) return;

    const cmdCtx = this._buildContext(ctx, message.author.id, message.guildId, message.channelId, message);
    if (!this._checkAccess(ctx, cmdCtx, command.ownerOnly, command.permission, command.guildOnly)) {
      await message.reply(t(ctx.config.language, 'common.noPermission'));
      return;
    }

    if (!canRunCommand(ctx.config, { ...cmdCtx, commandName: command.name })) return;

    const cdKey = `${command.name}:${message.author.id}`;
    const cdSecs = command.cooldown ?? ctx.config.cooldowns[command.name] ?? 0;
    if (cdSecs > 0 && this.cooldowns.isOnCooldown(cdKey)) {
      await message.reply(
        t(ctx.config.language, 'common.cooldown', { seconds: this.cooldowns.getRemaining(cdKey) }),
      );
      return;
    }

    try {
      await command.execute(ctx, message, args);
      if (cdSecs > 0) this.cooldowns.set(cdKey, cdSecs);
    } catch (err) {
      console.error(`[${ctx.config.id}] prefix ${command.name} failed:`, err);
      await message.reply(t(ctx.config.language, 'common.error'));
    }
  }

  async handleContextMenu(
    ctx: BotContext,
    interaction: ContextMenuCommandInteraction,
  ): Promise<void> {
    const type = interaction.isUserContextMenuCommand() ? 'user' : 'message';
    const cmd = this.registry.contextMenus.get(`${type}:${interaction.commandName}`);
    if (!cmd) return;

    if (!isModuleEnabled(ctx.config, cmd.module)) return;

    const cmdCtx = this._buildContext(ctx, interaction.user.id, interaction.guildId, interaction.channelId, interaction);
    if (!this._checkAccess(ctx, cmdCtx, cmd.ownerOnly, cmd.permission, true)) {
      await interaction.reply({
        content: t(ctx.config.language, 'common.noPermission'),
        ephemeral: true,
      });
      return;
    }

    try {
      await cmd.execute(ctx, interaction);
    } catch (err) {
      console.error(`[${ctx.config.id}] context ${cmd.name} failed:`, err);
      await interaction.reply({
        content: t(ctx.config.language, 'common.error'),
        ephemeral: true,
      });
    }
  }

  async handleAutocomplete(ctx: BotContext, interaction: AutocompleteInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand(false);
    const cmd = sub
      ? [...this.registry.slashCommands.values()].find(
          (c) => moduleMatchesSlash(c.module, interaction.commandName) && toSlashName(c.name) === sub,
        )
      : this.registry.slashCommands.get(interaction.commandName)
        ?? [...this.registry.slashCommands.values()].find((c) => toSlashName(c.name) === interaction.commandName);
    if (!cmd?.autocomplete) return;
    try {
      await cmd.autocomplete(ctx, interaction);
    } catch (err) {
      console.error(`[${ctx.config.id}] autocomplete ${cmd.name} failed:`, err);
    }
  }

  private _buildContext(
    ctx: BotContext,
    userId: string,
    guildId?: string | null,
    channelId?: string | null,
    source?: Message | ChatInputCommandInteraction | ContextMenuCommandInteraction,
  ) {
    let memberRoles: string[] | undefined;
    if (source && 'member' in source && source.member && 'roles' in source.member) {
      memberRoles = [...(source.member.roles as { cache: { keys: () => Iterable<string> } }).cache.keys()];
    }
    return {
      userId,
      guildId: guildId ?? undefined,
      channelId: channelId ?? undefined,
      memberRoles,
      commandName: '',
    };
  }

  private _checkAccess(
    ctx: BotContext,
    cmdCtx: ReturnType<typeof this._buildContext>,
    ownerOnly?: boolean,
    permission?: string,
    guildOnly?: boolean,
  ): boolean {
    if (guildOnly && !cmdCtx.guildId) return false;
    if (ownerOnly && !isOwner(ctx.config, cmdCtx.userId)) return false;
    if (permission && !hasPermission(ctx.config, { ...cmdCtx, commandName: '' }, permission)) return false;
    return true;
  }
}
