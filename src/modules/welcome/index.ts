import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type GuildMember,
} from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { replacePlaceholders } from '../../utils/helpers.js';

async function fetchWelcomeImage(url: string, data: Record<string, string>): Promise<Buffer | null> {
  try {
    const res = await fetch(`${url}/welcome`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export const welcomeModule: ModuleDefinition = {
  name: 'welcome',
  description: 'Welcome and goodbye messages',

  slashCommands: [
    {
      name: 'welcome',
      description: 'Configure welcome messages',
      module: 'welcome',
      permission: 'admin.welcome',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'message', type: 3, required: true },
        { name: 'autorole', type: 8, required: false },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const message = interaction.options.getString('message', true);
        const autorole = interaction.options.getRole('autorole');
        const config = { channelId: channel.id, message, autoroleId: autorole?.id, embed: true };
        getDb().prepare(`INSERT OR REPLACE INTO welcome_config (guild_id, config) VALUES (?, ?)`).run(
          interaction.guild!.id, JSON.stringify(config),
        );
        await interaction.reply({
          embeds: [new EmbedBuilder().setDescription(`Welcome configured for ${channel}`).setColor(ctx.colors.success!)],
          ephemeral: true,
        });
      },
    },
    {
      name: 'goodbye',
      description: 'Configure goodbye messages',
      module: 'welcome',
      permission: 'admin.welcome',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'message', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const message = interaction.options.getString('message', true);
        const existing = getDb().prepare(`SELECT config FROM welcome_config WHERE guild_id = ?`).get(interaction.guild!.id) as { config: string } | undefined;
        const config = existing ? { ...JSON.parse(existing.config), goodbyeChannelId: channel.id, goodbyeMessage: message } : { goodbyeChannelId: channel.id, goodbyeMessage: message };
        getDb().prepare(`INSERT OR REPLACE INTO welcome_config (guild_id, config) VALUES (?, ?)`).run(
          interaction.guild!.id, JSON.stringify(config),
        );
        await interaction.reply({
          embeds: [new EmbedBuilder().setDescription(`Goodbye configured for ${channel}`).setColor(ctx.colors.success!)],
          ephemeral: true,
        });
      },
    },
  ],

  registerEvents: (ctx) => {
    const joinedBefore = new Set<string>();

    ctx.client.on('guildMemberAdd', async (member: GuildMember) => {
      const row = getDb().prepare(`SELECT config FROM welcome_config WHERE guild_id = ?`).get(member.guild.id) as { config: string } | undefined;
      if (!row) return;
      const config = JSON.parse(row.config);

      const rejoinKey = `${member.guild.id}:${member.id}`;
      const isRejoin = joinedBefore.has(rejoinKey);
      joinedBefore.add(rejoinKey);

      if (config.autoroleId) {
        const role = member.guild.roles.cache.get(config.autoroleId);
        if (role) await member.roles.add(role).catch(() => {});
      }

      const vars = {
        user: member.user.tag,
        mention: member.toString(),
        server: member.guild.name,
        count: String(member.guild.memberCount),
      };

      if (config.channelId) {
        const channel = member.guild.channels.cache.get(config.channelId);
        if (channel?.isTextBased()) {
          const text = replacePlaceholders(config.message ?? 'Welcome {mention}!', vars);
          const embed = new EmbedBuilder()
            .setDescription(text)
            .setColor(ctx.colors.primary!)
            .setThumbnail(member.user.displayAvatarURL());

          const files = [];
          if (ctx.config.python.enabled) {
            const img = await fetchWelcomeImage(ctx.config.python.url, {
              username: member.user.username,
              avatar: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
              server: member.guild.name,
            });
            if (img) files.push({ attachment: img, name: 'welcome.png' });
          }

          const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder().setLabel('Rules').setStyle(ButtonStyle.Secondary).setCustomId('welcome_rules'),
          );

          await channel.send({ embeds: [embed], components: [row], files });
        }
      }

      if (config.dmWelcome) {
        await member.send(replacePlaceholders(config.dmMessage ?? 'Welcome to {server}!', vars)).catch(() => {});
      }
    });

    ctx.client.on('guildMemberRemove', async (member) => {
      const row = getDb().prepare(`SELECT config FROM welcome_config WHERE guild_id = ?`).get(member.guild.id) as { config: string } | undefined;
      if (!row) return;
      const config = JSON.parse(row.config);
      if (!config.goodbyeChannelId) return;

      const channel = member.guild.channels.cache.get(config.goodbyeChannelId);
      if (channel?.isTextBased()) {
        const text = replacePlaceholders(config.goodbyeMessage ?? 'Goodbye {user}!', {
          user: member.user.tag,
          server: member.guild.name,
        });
        await channel.send({
          embeds: [new EmbedBuilder().setDescription(text).setColor(ctx.colors.warning!)],
        });
      }
    });
  },
};
