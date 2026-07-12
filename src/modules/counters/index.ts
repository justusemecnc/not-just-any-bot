import { EmbedBuilder, ChannelType } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { getCounters, updateGuildCounters, scheduleCounterUpdates } from './counterEngine.js';
import type { CounterType } from '../../utils/counterFormat.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

const COUNTER_TYPES = ['members', 'bots', 'humans', 'online', 'boosts', 'date', 'time'] as const;

let stopScheduler: (() => void) | null = null;

export const countersModule: ModuleDefinition = {
  name: 'counters',
  description: 'Dynamic member and stat counters',

  slashCommands: [
    {
      name: 'set',
      description: 'Set a counter channel with custom template',
      module: 'counters',
      permission: 'admin.counters',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Voice or text channel to rename', type: 7, required: true },
        { name: 'template', description: 'e.g. %d Members, Members: {members}', type: 3, required: true },
        { name: 'type', description: 'What number %d uses', type: 3, required: false, choices: COUNTER_TYPES.map((t) => ({ name: t, value: t })) },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const template = interaction.options.getString('template', true);
        const type = (interaction.options.getString('type') ?? 'members') as CounterType;

        if (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildCategory) {
          await interaction.reply({ content: 'Use a voice, text, or category channel.', ephemeral: true });
          return;
        }

        getDb().prepare(
          `INSERT OR REPLACE INTO counter_channels (guild_id, channel_id, template, type) VALUES (?, ?, ?, ?)`,
        ).run(interaction.guild!.id, channel.id, template, type);

        await updateGuildCounters(ctx, interaction.guild!, true);
        await interaction.reply({
          embeds: [embed(ctx, 'Counter Set', `**Channel:** ${channel}\n**Template:** \`${template}\`\n**Type:** ${type}\n\nPlaceholders: \`%d\` \`{count}\` \`{members}\` \`{bots}\` \`{humans}\` \`{online}\` \`{boosts}\` \`{date}\` \`{time}\``, 'success')],
        });
      },
    },
    {
      name: 'remove',
      description: 'Remove a counter channel',
      module: 'counters',
      permission: 'admin.counters',
      guildOnly: true,
      options: [{ name: 'channel', type: 7, required: true }],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        getDb().prepare(`DELETE FROM counter_channels WHERE guild_id = ? AND channel_id = ?`).run(interaction.guild!.id, channel.id);
        await interaction.reply({ embeds: [embed(ctx, 'Counter Removed', `Removed counter from ${channel}`, 'success')] });
      },
    },
    {
      name: 'list',
      description: 'List all counter channels',
      module: 'counters',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const rows = getCounters(interaction.guild!.id);
        const desc = rows.length
          ? rows.map((r) => `<#${r.channel_id}> — \`${r.template}\` (${r.type})`).join('\n')
          : 'No counters yet. Use `/counters set`';
        await interaction.reply({ embeds: [embed(ctx, 'Counter Channels', desc)] });
      },
    },
    {
      name: 'refresh',
      description: 'Force refresh all counters now',
      module: 'counters',
      permission: 'admin.counters',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        await updateGuildCounters(ctx, interaction.guild!, true);
        await interaction.reply({ embeds: [embed(ctx, 'Refreshed', 'All counters updated.', 'success')] });
      },
    },
    {
      name: 'templates',
      description: 'Show counter template examples',
      module: 'counters',
      execute: async (ctx, interaction) => {
        await interaction.reply({
          embeds: [embed(ctx, 'Counter Templates', [
            '`%d Members`',
            '`Members: {members}`',
            '`There are {members} Members`',
            '`Bots: {bots}`',
            '`{humans} Humans | {online} Online`',
            '`{date} | {time}`',
            '`Boosts: {boosts}`',
          ].join('\n'))],
          ephemeral: true,
        });
      },
    },
  ],

  onLoad: async (ctx) => {
    stopScheduler?.();
    stopScheduler = scheduleCounterUpdates(ctx);
    setTimeout(async () => {
      for (const guild of ctx.client.guilds.cache.values()) {
        await updateGuildCounters(ctx, guild, true);
      }
    }, 3000);
  },

  onUnload: async () => {
    stopScheduler?.();
    stopScheduler = null;
  },

  registerEvents: (ctx) => {
    ctx.client.on('guildMemberAdd', async (member) => {
      await updateGuildCounters(ctx, member.guild);
    });
    ctx.client.on('guildMemberRemove', async (member) => {
      await updateGuildCounters(ctx, member.guild);
    });
    ctx.client.on('presenceUpdate', async (_old, member) => {
      if (!member.guild) return;
      const hasOnline = getCounters(member.guild.id).some((c) => c.type === 'online');
      if (hasOnline) await updateGuildCounters(ctx, member.guild);
    });
  },
};
