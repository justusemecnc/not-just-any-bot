import { ChannelType, EmbedBuilder } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import {
  getCountingChannel,
  getGuildCountingChannels,
  setCountingChannel,
  removeCountingChannel,
  resetCountingChannel,
  setCountingTimeout,
  handleCountingMessage,
  scheduleCountingRescue,
  rebuildCountingState,
  isBotDeleting,
  forceSendNextCount,
} from './countingEngine.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

let stopScheduler: (() => void) | null = null;

export const countingModule: ModuleDefinition = {
  name: 'counting',
  description: 'Sequential number counting game',

  slashCommands: [
    {
      name: 'setup',
      description: 'Set a channel for the counting game',
      module: 'counting',
      permission: 'admin.counting',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Text channel for counting', type: 7, required: true },
        { name: 'timeout', description: 'Minutes before bot continues (default 5)', type: 4, required: false },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const timeout = interaction.options.getInteger('timeout') ?? 5;

        if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
          await interaction.reply({ content: 'Pick a text channel.', ephemeral: true });
          return;
        }
        if (timeout < 1 || timeout > 60) {
          await interaction.reply({ content: 'Timeout must be between 1 and 60 minutes.', ephemeral: true });
          return;
        }

        setCountingChannel(interaction.guild!.id, channel.id, timeout);
        await interaction.reply({
          embeds: [
            embed(
              ctx,
              'Counting Channel Set',
              `**Channel:** ${channel}\n**Next number:** 1\n**Bot rescue:** after ${timeout} min if a player stops the chain\n\nRules: one number per message, alternate players, wrong number only removes your message, same person twice only removes their message.`,
              'success',
            ),
          ],
        });
      },
    },
    {
      name: 'remove',
      description: 'Disable counting in a channel',
      module: 'counting',
      permission: 'admin.counting',
      guildOnly: true,
      options: [{ name: 'channel', description: 'Counting channel to remove', type: 7, required: true }],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        removeCountingChannel(interaction.guild!.id, channel.id);
        await interaction.reply({ embeds: [embed(ctx, 'Counting Removed', `Stopped counting in ${channel}.`, 'success')] });
      },
    },
    {
      name: 'reset',
      description: 'Reset the count back to 1',
      module: 'counting',
      permission: 'admin.counting',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Counting channel', type: 7, required: true },
        { name: 'start', description: 'Number to start from (default 1)', type: 4, required: false },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const start = interaction.options.getInteger('start') ?? 1;
        const state = getCountingChannel(interaction.guild!.id, channel.id);

        if (!state) {
          await interaction.reply({ content: 'That channel is not a counting channel.', ephemeral: true });
          return;
        }

        resetCountingChannel(interaction.guild!.id, channel.id, start);
        await interaction.reply({
          embeds: [embed(ctx, 'Count Reset', `Next number in ${channel} is **${start}**.`, 'success')],
        });
      },
    },
    {
      name: 'status',
      description: 'Show counting progress in a channel',
      module: 'counting',
      guildOnly: true,
      options: [{ name: 'channel', description: 'Counting channel', type: 7, required: false }],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel');
        const guildId = interaction.guild!.id;

        if (channel) {
          const state = getCountingChannel(guildId, channel.id);
          if (!state) {
            await interaction.reply({ content: 'That channel is not a counting channel.', ephemeral: true });
            return;
          }
          const last = state.last_user_id ? `<@${state.last_user_id}>` : 'nobody yet';
          const byBot = state.last_by_bot ? ' (bot rescue)' : '';
          await interaction.reply({
            embeds: [
              embed(
                ctx,
                'Counting Status',
                `**Channel:** ${channel}\n**Next number:** ${state.next_number}\n**Last count:** ${last}${byBot}\n**Rescue timeout:** ${state.timeout_minutes} min`,
              ),
            ],
          });
          return;
        }

        const rows = getGuildCountingChannels(guildId);
        const desc = rows.length
          ? rows.map((r) => `<#${r.channel_id}> — next **${r.next_number}** (${r.timeout_minutes} min timeout)`).join('\n')
          : 'No counting channels. Use `/counting setup`';
        await interaction.reply({ embeds: [embed(ctx, 'Counting Channels', desc)] });
      },
    },
    {
      name: 'timeout',
      description: 'Change how long before the bot sends the next number',
      module: 'counting',
      permission: 'admin.counting',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Counting channel', type: 7, required: true },
        { name: 'minutes', description: 'Minutes to wait (1-60)', type: 4, required: true },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const minutes = interaction.options.getInteger('minutes', true);
        const state = getCountingChannel(interaction.guild!.id, channel.id);

        if (!state) {
          await interaction.reply({ content: 'That channel is not a counting channel.', ephemeral: true });
          return;
        }
        if (minutes < 1 || minutes > 60) {
          await interaction.reply({ content: 'Timeout must be between 1 and 60 minutes.', ephemeral: true });
          return;
        }

        setCountingTimeout(interaction.guild!.id, channel.id, minutes);
        await interaction.reply({
          embeds: [embed(ctx, 'Timeout Updated', `Bot will rescue after **${minutes}** minutes in ${channel}.`, 'success')],
        });
      },
    },
    {
      name: 'debug',
      description: 'Force the bot to send the next number (testing)',
      module: 'counting',
      ownerOnly: true,
      guildOnly: true,
      options: [{ name: 'channel', description: 'Counting channel', type: 7, required: true }],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);

        try {
          const sent = await forceSendNextCount(ctx, interaction.guild!.id, channel.id);
          await interaction.reply({
            embeds: [embed(ctx, 'Debug Rescue', `Sent **${sent}** in ${channel}. Next number is **${sent + 1}**.`, 'success')],
            ephemeral: true,
          });
        } catch {
          await interaction.reply({ content: 'That channel is not a counting channel.', ephemeral: true });
        }
      },
    },
  ],

  onLoad: async (ctx) => {
    stopScheduler?.();
    stopScheduler = scheduleCountingRescue(ctx);
  },

  onUnload: async () => {
    stopScheduler?.();
    stopScheduler = null;
  },

  registerEvents: (ctx) => {
    const onDelete = async (guildId: string, channelId: string) => {
      if (!getCountingChannel(guildId, channelId)) return;
      try {
        await rebuildCountingState(ctx, guildId, channelId);
      } catch {
        // channel fetch can fail — not fatal
      }
    };

    ctx.client.on('messageCreate', async (message) => {
      try {
        await handleCountingMessage(ctx, message);
      } catch {
        // counting shouldn't take down the bot
      }
    });

    ctx.client.on('messageDelete', async (message) => {
      if (!message.guild || !message.channel.isTextBased() || message.channel.isDMBased()) return;
      if (isBotDeleting(message.id)) return;
      await onDelete(message.guild.id, message.channel.id);
    });

    ctx.client.on('messageDeleteBulk', async (messages) => {
      const first = messages.first();
      if (!first?.guild || !first.channel.isTextBased() || first.channel.isDMBased()) return;
      if (messages.some((m) => isBotDeleting(m.id))) return;
      await onDelete(first.guild.id, first.channel.id);
    });
  },
};
