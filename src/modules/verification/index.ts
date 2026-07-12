import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

function getVerifyConfig(guildId: string) {
  const row = getDb().prepare(`SELECT config FROM verify_config WHERE guild_id = ?`).get(guildId) as { config: string } | undefined;
  return row ? JSON.parse(row.config) : { roleId: null, channelId: null, message: 'Click to verify!' };
}

export const verificationModule: ModuleDefinition = {
  name: 'verification',
  description: 'Member verification and auto-roles',

  slashCommands: [
    {
      name: 'panel',
      description: 'Create a verification button panel',
      module: 'verification',
      permission: 'admin.verify',
      guildOnly: true,
      options: [
        { name: 'channel', type: 7, required: true },
        { name: 'role', type: 8, required: true },
        { name: 'message', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const role = interaction.options.getRole('role', true);
        const message = interaction.options.getString('message') ?? 'Click the button below to verify and get access!';
        const config = { roleId: role.id, channelId: channel.id, message };
        getDb().prepare(`INSERT OR REPLACE INTO verify_config (guild_id, config) VALUES (?, ?)`).run(interaction.guild!.id, JSON.stringify(config));

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel('✅ Verify').setStyle(ButtonStyle.Success).setCustomId(`verify:${role.id}`),
        );
        const ch = await interaction.guild!.channels.fetch(channel.id);
        if (ch?.isTextBased() && 'send' in ch) {
          await ch.send({ embeds: [embed(ctx, 'Verification', message)], components: [row] });
        }
        await interaction.reply({ embeds: [embed(ctx, 'Verify Panel', `Verification panel sent to ${channel}`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'autorole',
      description: 'Set auto-role for new members',
      module: 'verification',
      permission: 'admin.verify',
      guildOnly: true,
      options: [{ name: 'role', type: 8, required: true }],
      execute: async (ctx, interaction) => {
        const role = interaction.options.getRole('role', true);
        const config = getVerifyConfig(interaction.guild!.id);
        config.autoRoleId = role.id;
        getDb().prepare(`INSERT OR REPLACE INTO verify_config (guild_id, config) VALUES (?, ?)`).run(interaction.guild!.id, JSON.stringify(config));
        await interaction.reply({ embeds: [embed(ctx, 'Auto Role', `New members get ${role}`, 'success')] });
      },
    },
    {
      name: 'check',
      description: 'Check a user account age and status',
      module: 'verification',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        const member = await interaction.guild!.members.fetch(user.id).catch(() => null);
        const accountAge = Math.floor((Date.now() - user.createdTimestamp) / 86_400_000);
        const joined = member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'N/A';
        const isVerified = member?.roles.cache.some((r) => {
          const cfg = getVerifyConfig(interaction.guild!.id);
          return cfg.roleId && r.id === cfg.roleId;
        });
        await interaction.reply({
          embeds: [embed(ctx, `Check: ${user.tag}`, [
            `**Account age:** ${accountAge} days`,
            `**Joined:** ${joined}`,
            `**Verified role:** ${isVerified ? 'Yes' : 'No'}`,
            `**Bot:** ${user.bot ? 'Yes' : 'No'}`,
          ].join('\n'))],
        });
      },
    },
    {
      name: 'forceverify',
      description: 'Manually verify a user',
      module: 'verification',
      permission: 'admin.verify',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'role', type: 8, required: false },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const roleOpt = interaction.options.getRole('role');
        const config = getVerifyConfig(interaction.guild!.id);
        const roleId = roleOpt?.id ?? config.roleId;
        if (!roleId) { await interaction.reply({ content: 'No verify role set.', ephemeral: true }); return; }
        const member = await interaction.guild!.members.fetch(user.id);
        const role = await interaction.guild!.roles.fetch(roleId);
        if (role) await member.roles.add(role);
        await interaction.reply({ embeds: [embed(ctx, 'Verified', `${user} verified.`, 'success')] });
      },
    },
    {
      name: 'unverify',
      description: 'Remove verified role from user',
      module: 'verification',
      permission: 'admin.verify',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const config = getVerifyConfig(interaction.guild!.id);
        if (!config.roleId) { await interaction.reply({ content: 'No verify role.', ephemeral: true }); return; }
        const member = await interaction.guild!.members.fetch(user.id);
        await member.roles.remove(config.roleId).catch(() => {});
        await interaction.reply({ embeds: [embed(ctx, 'Unverified', `${user} unverified.`, 'warning')] });
      },
    },
  ],

  registerEvents: (ctx) => {
    ctx.client.on('guildMemberAdd', async (member) => {
      const config = getVerifyConfig(member.guild.id);
      if (config.autoRoleId) {
        const role = member.guild.roles.cache.get(config.autoRoleId);
        if (role) await member.roles.add(role).catch(() => {});
      }
    });

    ctx.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isButton() || !interaction.customId.startsWith('verify:')) return;
      const roleId = interaction.customId.slice(7);
      const member = interaction.member;
      if (!member || typeof member.roles === 'string' || !interaction.guild) return;
      const role = await interaction.guild.roles.fetch(roleId);
      if (!role) { await interaction.reply({ content: 'Role gone.', ephemeral: true }); return; }
      if ('add' in member.roles) await member.roles.add(role);
      await interaction.reply({ embeds: [embed(ctx, 'Verified!', `You now have ${role.name}`, 'success')], ephemeral: true });
    });
  },
};
