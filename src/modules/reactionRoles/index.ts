import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';

interface RoleMenuConfig {
  roles: { roleId: string; label: string; emoji?: string }[];
  exclusive?: boolean;
  requiredRoleId?: string;
}

export const reactionRolesModule: ModuleDefinition = {
  name: 'reactionRoles',
  description: 'Reaction, button, and select menu roles',

  slashCommands: [
    {
      name: 'buttonroles',
      description: 'Create a button role menu',
      module: 'reactionRoles',
      permission: 'admin.roles',
      guildOnly: true,
      options: [
        { name: 'title', type: 3, required: true },
        { name: 'role1', type: 8, required: true },
        { name: 'label1', type: 3, required: true },
        { name: 'role2', type: 8, required: false },
        { name: 'label2', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const title = interaction.options.getString('title', true);
        const roles: RoleMenuConfig['roles'] = [];
        for (let i = 1; i <= 2; i++) {
          const role = interaction.options.getRole(`role${i}`);
          const label = interaction.options.getString(`label${i}`);
          if (role && label) roles.push({ roleId: role.id, label });
        }

        const row = new ActionRowBuilder<ButtonBuilder>();
        for (const r of roles) {
          row.addComponents(
            new ButtonBuilder().setLabel(r.label).setStyle(ButtonStyle.Primary).setCustomId(`rr:${r.roleId}`),
          );
        }

        const msg = await interaction.reply({
          embeds: [new EmbedBuilder().setTitle(title).setColor(ctx.colors.primary!)],
          components: [row],
          fetchReply: true,
        });

        getDb().prepare(
          `INSERT INTO reaction_roles (guild_id, channel_id, message_id, type, config) VALUES (?, ?, ?, ?, ?)`,
        ).run(interaction.guild!.id, interaction.channelId, msg.id, 'button', JSON.stringify({ roles }));
      },
    },
    {
      name: 'selectroles',
      description: 'Create a select menu role picker',
      module: 'reactionRoles',
      permission: 'admin.roles',
      guildOnly: true,
      options: [
        { name: 'title', type: 3, required: true },
        { name: 'role1', type: 8, required: true },
        { name: 'label1', type: 3, required: true },
        { name: 'role2', type: 8, required: false },
        { name: 'label2', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const title = interaction.options.getString('title', true);
        const options = [];
        for (let i = 1; i <= 2; i++) {
          const role = interaction.options.getRole(`role${i}`);
          const label = interaction.options.getString(`label${i}`);
          if (role && label) options.push({ label, value: role.id });
        }

        const select = new StringSelectMenuBuilder()
          .setCustomId('selectroles')
          .setPlaceholder('Pick your roles')
          .addOptions(options);

        const msg = await interaction.reply({
          embeds: [new EmbedBuilder().setTitle(title).setColor(ctx.colors.primary!)],
          components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
          fetchReply: true,
        });

        getDb().prepare(
          `INSERT INTO reaction_roles (guild_id, channel_id, message_id, type, config) VALUES (?, ?, ?, ?, ?)`,
        ).run(interaction.guild!.id, interaction.channelId, msg.id, 'select', JSON.stringify({ roles: options.map((o) => ({ roleId: o.value, label: o.label })) }));
      },
    },
  ],

  registerEvents: (ctx) => {
    ctx.client.on('interactionCreate', async (interaction) => {
      if (!interaction.guild) return;

      if (interaction.isButton() && interaction.customId.startsWith('rr:')) {
        const roleId = interaction.customId.slice(3);
        const member = interaction.member;
        if (!member || !interaction.guild || !('roles' in member) || !('cache' in member.roles)) return;
        const role = interaction.guild.roles.cache.get(roleId);
        if (!role) return;

        if (member.roles.cache.has(roleId)) {
          await member.roles.remove(roleId);
          await interaction.reply({ content: `Removed ${role.name}`, ephemeral: true });
        } else {
          await member.roles.add(roleId);
          await interaction.reply({ content: `Added ${role.name}`, ephemeral: true });
        }
      }

      if (interaction.isStringSelectMenu() && interaction.customId === 'selectroles') {
        const member = interaction.member;
        if (!member || !interaction.guild || !('roles' in member)) return;
        const added: string[] = [];
        for (const roleId of interaction.values) {
          const role = interaction.guild.roles.cache.get(roleId);
          if (role && 'add' in member.roles) {
            await member.roles.add(roleId).catch(() => {});
            added.push(role.name);
          }
        }
        await interaction.reply({ content: `Roles added: ${added.join(', ')}`, ephemeral: true });
      }
    });

    ctx.client.on('messageReactionAdd', async (reaction, user) => {
      if (user.bot || !reaction.message.guild) return;
      const row = getDb().prepare(
        `SELECT config FROM reaction_roles WHERE guild_id = ? AND message_id = ? AND type = 'reaction'`,
      ).get(reaction.message.guild.id, reaction.message.id) as { config: string } | undefined;
      if (!row) return;
      const config = JSON.parse(row.config) as RoleMenuConfig;
      const emoji = reaction.emoji.name ?? reaction.emoji.toString();
      const match = config.roles.find((r) => r.emoji === emoji);
      if (!match) return;
      const member = await reaction.message.guild.members.fetch(user.id);
      await member.roles.add(match.roleId).catch(() => {});
    });
  },
};
