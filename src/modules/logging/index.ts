import { EmbedBuilder, type Message, type PartialMessage, type GuildMember } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';

const logChannels = new Map<string, Map<string, string>>();

function getLogChannel(guildId: string, eventType: string): string | undefined {
  return logChannels.get(guildId)?.get(eventType);
}

async function sendLog(ctx: BotContext, guildId: string, eventType: string, embed: EmbedBuilder): Promise<void> {
  const channelId = getLogChannel(guildId, eventType) ?? ctx.config.logging.channelId;
  if (!channelId) return;
  const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
  if (channel?.isTextBased() && 'send' in channel) {
    await channel.send({ embeds: [embed] }).catch(() => {});
  }
}

function logEmbed(ctx: BotContext, title: string, desc: string): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(desc)
    .setColor(ctx.colors.info ?? ctx.colors.primary!)
    .setTimestamp();
}

export const loggingModule: ModuleDefinition = {
  name: 'logging',
  description: 'Server event logging',

  slashCommands: [
    {
      name: 'setlog',
      description: 'Set a log channel for an event type',
      module: 'logging',
      permission: 'admin.logs',
      guildOnly: true,
      options: [
        { name: 'type', type: 3, required: true, choices: [
          { name: 'messages', value: 'messages' },
          { name: 'members', value: 'members' },
          { name: 'moderation', value: 'moderation' },
          { name: 'channels', value: 'channels' },
          { name: 'roles', value: 'roles' },
          { name: 'voice', value: 'voice' },
        ]},
        { name: 'channel', type: 7, required: true },
      ],
      execute: async (ctx, interaction) => {
        const type = interaction.options.getString('type', true);
        const channel = interaction.options.getChannel('channel', true);
        getDb().prepare(
          `INSERT OR REPLACE INTO log_channels (guild_id, event_type, channel_id) VALUES (?, ?, ?)`,
        ).run(interaction.guild!.id, type, channel.id);

        if (!logChannels.has(interaction.guild!.id)) logChannels.set(interaction.guild!.id, new Map());
        logChannels.get(interaction.guild!.id)!.set(type, channel.id);

        await interaction.reply({
          embeds: [logEmbed(ctx, 'Log channel set', `${type} → ${channel}`)],
          ephemeral: true,
        });
      },
    },
  ],

  onLoad: async (ctx) => {
    const rows = getDb().prepare(`SELECT guild_id, event_type, channel_id FROM log_channels`).all() as {
      guild_id: string; event_type: string; channel_id: string;
    }[];
    for (const row of rows) {
      if (!logChannels.has(row.guild_id)) logChannels.set(row.guild_id, new Map());
      logChannels.get(row.guild_id)!.set(row.event_type, row.channel_id);
    }
  },

  registerEvents: (ctx) => {
    ctx.client.on('messageDelete', async (message) => {
      if (!message.guild || message.author?.bot) return;
      await sendLog(ctx, message.guild.id, 'messages', logEmbed(ctx, 'Message Deleted',
        `**Author:** ${message.author?.tag}\n**Channel:** ${message.channel}\n**Content:** ${message.content?.slice(0, 1000) ?? '[embed/attachment]'}`));
    });

    ctx.client.on('messageUpdate', async (oldMsg: Message | PartialMessage, newMsg: Message | PartialMessage) => {
      if (!newMsg.guild || newMsg.author?.bot || oldMsg.content === newMsg.content) return;
      await sendLog(ctx, newMsg.guild.id, 'messages', logEmbed(ctx, 'Message Edited',
        `**Author:** ${newMsg.author?.tag}\n**Before:** ${oldMsg.content?.slice(0, 500)}\n**After:** ${newMsg.content?.slice(0, 500)}`));
    });

    ctx.client.on('guildMemberAdd', async (member) => {
      await sendLog(ctx, member.guild.id, 'members', logEmbed(ctx, 'Member Joined',
        `**User:** ${member.user.tag} (${member.id})\n**Account created:** <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`));
    });

    ctx.client.on('guildMemberRemove', async (member) => {
      await sendLog(ctx, member.guild.id, 'members', logEmbed(ctx, 'Member Left',
        `**User:** ${member.user.tag} (${member.id})`));
    });

    ctx.client.on('guildMemberUpdate', async (oldMember, newMember) => {
      if (oldMember.nickname !== newMember.nickname) {
        await sendLog(ctx, newMember.guild.id, 'members', logEmbed(ctx, 'Nickname Changed',
          `**User:** ${newMember.user.tag}\n**Before:** ${oldMember.nickname ?? oldMember.user.username}\n**After:** ${newMember.nickname ?? newMember.user.username}`));
      }
    });

    ctx.client.on('channelCreate', async (channel) => {
      if (!('guild' in channel) || !channel.guild) return;
      await sendLog(ctx, channel.guild.id, 'channels', logEmbed(ctx, 'Channel Created', `**Channel:** ${channel.name}`));
    });

    ctx.client.on('channelDelete', async (channel) => {
      if (!('guild' in channel) || !channel.guild) return;
      await sendLog(ctx, channel.guild.id, 'channels', logEmbed(ctx, 'Channel Deleted', `**Channel:** ${channel.name}`));
    });

    ctx.client.on('roleCreate', async (role) => {
      await sendLog(ctx, role.guild.id, 'roles', logEmbed(ctx, 'Role Created', `**Role:** ${role.name}`));
    });

    ctx.client.on('roleDelete', async (role) => {
      await sendLog(ctx, role.guild.id, 'roles', logEmbed(ctx, 'Role Deleted', `**Role:** ${role.name}`));
    });

    ctx.client.on('voiceStateUpdate', async (oldState, newState) => {
      const member = newState.member;
      if (!member) return;
      if (!oldState.channel && newState.channel) {
        await sendLog(ctx, member.guild.id, 'voice', logEmbed(ctx, 'Voice Join', `**User:** ${member.user.tag}\n**Channel:** ${newState.channel.name}`));
      } else if (oldState.channel && !newState.channel) {
        await sendLog(ctx, member.guild.id, 'voice', logEmbed(ctx, 'Voice Leave', `**User:** ${member.user.tag}\n**Channel:** ${oldState.channel.name}`));
      } else if (oldState.channel && newState.channel && oldState.channel.id !== newState.channel.id) {
        await sendLog(ctx, member.guild.id, 'voice', logEmbed(ctx, 'Voice Move',
          `**User:** ${member.user.tag}\n**From:** ${oldState.channel.name}\n**To:** ${newState.channel.name}`));
      }
    });
  },
};
