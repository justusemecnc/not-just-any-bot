import {
  EmbedBuilder,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type GuildMember,
  type TextChannel,
} from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { generateCaseId, parseDuration } from '../../utils/helpers.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

function _modCheck(member: GuildMember, botMember: GuildMember): boolean {
  return member.roles.highest.position < botMember.roles.highest.position;
}

async function _logCase(
  guildId: string, userId: string, modId: string, action: string, reason: string, duration?: number,
): Promise<string> {
  const caseId = generateCaseId();
  getDb().prepare(
    `INSERT INTO mod_cases (case_id, guild_id, user_id, moderator_id, action, reason, duration) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(caseId, guildId, userId, modId, action, reason, duration ?? null);
  return caseId;
}

export const moderationModule: ModuleDefinition = {
  name: 'moderation',
  description: 'Moderation commands and auto-mod',

  slashCommands: [
    {
      name: 'ban',
      description: 'Ban a member',
      module: 'moderation',
      permission: 'mod.ban',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'reason', type: 3, required: false },
        { name: 'delete_days', description: 'Days of messages to delete', type: 4, required: false },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const reason = interaction.options.getString('reason') ?? 'No reason';
        const deleteDays = interaction.options.getInteger('delete_days') ?? 0;
        // Someone WILL try to ban the bot. This line is for that hero.
        if (user.id === ctx.client.user?.id) {
          await interaction.reply({ content: 'Nice try, chaos goblin.', ephemeral: true });
          return;
        }
        const member = await interaction.guild!.members.fetch(user.id).catch(() => null);
        if (member && !_modCheck(member, interaction.guild!.members.me!)) {
          await interaction.reply({ content: 'Cannot ban someone above me.', ephemeral: true });
          return;
        }
        await interaction.guild!.members.ban(user.id, { reason, deleteMessageSeconds: deleteDays * 86400 });
        const caseId = await _logCase(interaction.guild!.id, user.id, interaction.user.id, 'ban', reason);
        await interaction.reply({ embeds: [embed(ctx, `Banned ${user.tag}`, `Case: ${caseId}\n${reason}`, 'error')] });
      },
    },
    {
      name: 'unban',
      description: 'Unban a user',
      module: 'moderation',
      permission: 'mod.ban',
      guildOnly: true,
      options: [{ name: 'user_id', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const userId = interaction.options.getString('user_id', true);
        await interaction.guild!.members.unban(userId);
        const caseId = await _logCase(interaction.guild!.id, userId, interaction.user.id, 'unban', 'Unbanned');
        await interaction.reply({ embeds: [embed(ctx, 'Unbanned', `Case: ${caseId}`, 'success')] });
      },
    },
    {
      name: 'mute',
      description: 'Mute a member',
      module: 'moderation',
      permission: 'mod.timeout',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'duration', type: 3, required: true },
        { name: 'reason', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const durStr = interaction.options.getString('duration', true);
        const ms = parseDuration(durStr);
        if (!ms) { await interaction.reply({ content: 'Invalid duration.', ephemeral: true }); return; }
        const reason = interaction.options.getString('reason') ?? 'Muted';
        await member.timeout(ms, reason);
        const caseId = await _logCase(interaction.guild!.id, member.id, interaction.user.id, 'mute', reason, ms);
        await interaction.reply({ embeds: [embed(ctx, `Muted ${member.user.tag}`, `Case: ${caseId}`, 'warning')] });
      },
    },
    {
      name: 'unmute',
      description: 'Remove timeout from member',
      module: 'moderation',
      permission: 'mod.timeout',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        await member.timeout(null);
        await interaction.reply({ embeds: [embed(ctx, 'Unmuted', `${member.user.tag} can speak again.`, 'success')] });
      },
    },
    {
      name: 'kick',
      description: 'Kick a member',
      module: 'moderation',
      permission: 'mod.kick',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'reason', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const reason = interaction.options.getString('reason') ?? 'No reason';
        if (!_modCheck(member, interaction.guild!.members.me!)) {
          await interaction.reply({ content: 'Cannot kick someone above me.', ephemeral: true });
          return;
        }
        await member.kick(reason);
        const caseId = await _logCase(interaction.guild!.id, member.id, interaction.user.id, 'kick', reason);
        await interaction.reply({ embeds: [embed(ctx, `Kicked ${member.user.tag}`, `Case: ${caseId}\n${reason}`, 'warning')] });
      },
    },
    {
      name: 'timeout',
      description: 'Timeout a member',
      module: 'moderation',
      permission: 'mod.timeout',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'duration', description: 'e.g. 10m, 1h, 1d', type: 3, required: true },
        { name: 'reason', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const durStr = interaction.options.getString('duration', true);
        const ms = parseDuration(durStr);
        if (!ms) { await interaction.reply({ content: 'Invalid duration. Use 10m, 1h, 1d.', ephemeral: true }); return; }
        const reason = interaction.options.getString('reason') ?? 'No reason';
        await member.timeout(ms, reason);
        const caseId = await _logCase(interaction.guild!.id, member.id, interaction.user.id, 'timeout', reason, ms);
        await interaction.reply({ embeds: [embed(ctx, `Timed out ${member.user.tag}`, `Case: ${caseId} | ${durStr}\n${reason}`, 'warning')] });
      },
    },
    {
      name: 'warn',
      description: 'Warn a member',
      module: 'moderation',
      permission: 'mod.warn',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'reason', type: 3, required: true },
        { name: 'points', type: 4, required: false },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const reason = interaction.options.getString('reason', true);
        const points = interaction.options.getInteger('points') ?? 1;
        getDb().prepare(
          `INSERT INTO warnings (guild_id, user_id, moderator_id, reason, points) VALUES (?, ?, ?, ?, ?)`,
        ).run(interaction.guild!.id, user.id, interaction.user.id, reason, points);
        const total = getDb().prepare(
          `SELECT SUM(points) as total FROM warnings WHERE guild_id = ? AND user_id = ?`,
        ).get(interaction.guild!.id, user.id) as { total: number };
        const caseId = await _logCase(interaction.guild!.id, user.id, interaction.user.id, 'warn', reason);
        await interaction.reply({
          embeds: [embed(ctx, `Warned ${user.tag}`, `Case: ${caseId}\nPoints: ${points} (total: ${total.total})\n${reason}`, 'warning')],
        });
      },
    },
    {
      name: 'warnings',
      description: 'View warning history',
      module: 'moderation',
      permission: 'mod.warn',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const rows = getDb().prepare(
          `SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10`,
        ).all(interaction.guild!.id, user.id) as { reason: string; points: number; created_at: string }[];
        const desc = rows.length
          ? rows.map((r, i) => `${i + 1}. [${r.points}pt] ${r.reason} — ${r.created_at}`).join('\n')
          : 'Clean record. Suspiciously clean.';
        await interaction.reply({ embeds: [embed(ctx, `Warnings: ${user.tag}`, desc)] });
      },
    },
    {
      name: 'purge',
      description: 'Delete messages in bulk',
      module: 'moderation',
      permission: 'mod.purge',
      guildOnly: true,
      options: [{ name: 'amount', type: 4, required: true, min_value: 1, max_value: 100 }],
      execute: async (ctx, interaction) => {
        const amount = interaction.options.getInteger('amount', true);
        const channel = interaction.channel as TextChannel;
        const deleted = await channel.bulkDelete(amount, true);
        await interaction.reply({ embeds: [embed(ctx, 'Purged', `Deleted ${deleted.size} messages.`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'clear',
      description: 'Clear chat messages',
      module: 'moderation',
      permission: 'mod.purge',
      guildOnly: true,
      options: [{ name: 'amount', type: 4, required: true, min_value: 1, max_value: 100 }],
      execute: async (ctx, interaction) => {
        const amount = interaction.options.getInteger('amount', true);
        const channel = interaction.channel as TextChannel;
        const deleted = await channel.bulkDelete(amount, true);
        await interaction.reply({ embeds: [embed(ctx, 'Cleared', `Removed ${deleted.size} messages.`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'lock',
      description: 'Lock a channel',
      module: 'moderation',
      permission: 'mod.lock',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const channel = interaction.channel as TextChannel;
        await channel.permissionOverwrites.edit(interaction.guild!.roles.everyone, { SendMessages: false });
        await interaction.reply({ embeds: [embed(ctx, 'Locked', `${channel} is now locked.`, 'warning')] });
      },
    },
    {
      name: 'unlock',
      description: 'Unlock a channel',
      module: 'moderation',
      permission: 'mod.lock',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const channel = interaction.channel as TextChannel;
        await channel.permissionOverwrites.edit(interaction.guild!.roles.everyone, { SendMessages: null });
        await interaction.reply({ embeds: [embed(ctx, 'Unlocked', `${channel} is open again.`, 'success')] });
      },
    },
    {
      name: 'slowmode',
      description: 'Set channel slowmode',
      module: 'moderation',
      permission: 'mod.lock',
      guildOnly: true,
      options: [{ name: 'seconds', type: 4, required: true, min_value: 0, max_value: 21600 }],
      execute: async (ctx, interaction) => {
        const seconds = interaction.options.getInteger('seconds', true);
        const channel = interaction.channel as TextChannel;
        await channel.setRateLimitPerUser(seconds);
        await interaction.reply({ embeds: [embed(ctx, 'Slowmode', `Set to ${seconds}s.`, 'info')] });
      },
    },
    {
      name: 'note',
      description: 'Add moderator note',
      module: 'moderation',
      permission: 'mod.note',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'note', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const note = interaction.options.getString('note', true);
        getDb().prepare(
          `INSERT INTO mod_notes (guild_id, user_id, moderator_id, note) VALUES (?, ?, ?, ?)`,
        ).run(interaction.guild!.id, user.id, interaction.user.id, note);
        await interaction.reply({ embeds: [embed(ctx, 'Note added', `For ${user.tag}: ${note}`, 'info')], ephemeral: true });
      },
    },
    {
      name: 'cases',
      description: 'View moderation history',
      module: 'moderation',
      permission: 'mod.cases',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user');
        const rows = user
          ? getDb().prepare(`SELECT * FROM mod_cases WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10`).all(interaction.guild!.id, user.id)
          : getDb().prepare(`SELECT * FROM mod_cases WHERE guild_id = ? ORDER BY created_at DESC LIMIT 10`).all(interaction.guild!.id);
        const typed = rows as { case_id: string; action: string; reason: string; created_at: string }[];
        const desc = typed.length
          ? typed.map((r) => `**${r.case_id}** [${r.action}] ${r.reason}`).join('\n')
          : 'No cases. Server is either perfect or mods are lazy.';
        await interaction.reply({ embeds: [embed(ctx, 'Mod Cases', desc)] });
      },
    },
    {
      name: 'tempban',
      description: 'Temporarily ban a member',
      module: 'moderation',
      permission: 'mod.ban',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'duration', description: 'e.g. 1d, 7d', type: 3, required: true },
        { name: 'reason', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const durStr = interaction.options.getString('duration', true);
        const ms = parseDuration(durStr);
        if (!ms) { await interaction.reply({ content: 'Invalid duration. Use 1d, 7d, etc.', ephemeral: true }); return; }
        const reason = interaction.options.getString('reason') ?? 'Temp ban';
        await interaction.guild!.members.ban(user.id, { reason });
        const caseId = await _logCase(interaction.guild!.id, user.id, interaction.user.id, 'tempban', reason, ms);
        setTimeout(() => interaction.guild!.members.unban(user.id).catch(() => {}), ms);
        await interaction.reply({ embeds: [embed(ctx, `Temp banned ${user.tag}`, `Case: ${caseId} | ${durStr}`, 'error')] });
      },
    },
    {
      name: 'softban',
      description: 'Ban and unban to delete messages',
      module: 'moderation',
      permission: 'mod.ban',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'reason', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const reason = interaction.options.getString('reason') ?? 'Soft ban';
        await interaction.guild!.members.ban(user.id, { reason, deleteMessageSeconds: 604800 });
        await interaction.guild!.members.unban(user.id);
        const caseId = await _logCase(interaction.guild!.id, user.id, interaction.user.id, 'softban', reason);
        await interaction.reply({ embeds: [embed(ctx, `Soft banned ${user.tag}`, `Case: ${caseId}`, 'warning')] });
      },
    },
    {
      name: 'jail',
      description: 'Jail a member with timeout',
      module: 'moderation',
      permission: 'mod.timeout',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'duration', type: 3, required: true },
        { name: 'reason', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const durStr = interaction.options.getString('duration', true);
        const ms = parseDuration(durStr) ?? 3_600_000;
        const reason = interaction.options.getString('reason') ?? 'Jailed';
        await member.timeout(ms, reason);
        const caseId = await _logCase(interaction.guild!.id, member.id, interaction.user.id, 'jail', reason, ms);
        await interaction.reply({ embeds: [embed(ctx, `Jailed ${member.user.tag}`, `Case: ${caseId}`, 'warning')] });
      },
    },
    {
      name: 'lockserver',
      description: 'Lock all text channels',
      module: 'moderation',
      permission: 'mod.lock',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        await interaction.deferReply();
        let count = 0;
        for (const channel of interaction.guild!.channels.cache.values()) {
          if (channel.isTextBased() && 'permissionOverwrites' in channel) {
            await channel.permissionOverwrites.edit(interaction.guild!.roles.everyone, { SendMessages: false }).catch(() => {});
            count++;
          }
        }
        await interaction.editReply({ embeds: [embed(ctx, 'Server Locked', `Locked ${count} channels.`, 'warning')] });
      },
    },
    {
      name: 'unlockserver',
      description: 'Unlock all text channels',
      module: 'moderation',
      permission: 'mod.lock',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        await interaction.deferReply();
        let count = 0;
        for (const channel of interaction.guild!.channels.cache.values()) {
          if (channel.isTextBased() && 'permissionOverwrites' in channel) {
            await channel.permissionOverwrites.edit(interaction.guild!.roles.everyone, { SendMessages: null }).catch(() => {});
            count++;
          }
        }
        await interaction.editReply({ embeds: [embed(ctx, 'Server Unlocked', `Unlocked ${count} channels.`, 'success')] });
      },
    },
    {
      name: 'nickname',
      description: 'Change a member nickname',
      module: 'moderation',
      permission: 'mod.nick',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'name', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const name = interaction.options.getString('name', true);
        const me = interaction.guild!.members.me;

        if (!me?.permissions.has(PermissionFlagsBits.ManageNicknames)) {
          await interaction.reply({
            content: 'I need the **Manage Nicknames** permission.',
            ephemeral: true,
          });
          return;
        }
        if (name.length < 1 || name.length > 32) {
          await interaction.reply({ content: 'Nickname must be 1–32 characters.', ephemeral: true });
          return;
        }
        if (!member.manageable) {
          await interaction.reply({
            content: member.id === interaction.guild!.ownerId
              ? 'Cannot change the **server owner**\'s nickname.'
              : 'Cannot change this nickname — move my role above theirs.',
            ephemeral: true,
          });
          return;
        }

        try {
          await member.setNickname(name);
        } catch (err) {
          const code = (err as { code?: number }).code;
          if (code === 50013) {
            await interaction.reply({
              content: 'Missing permissions. Give me **Manage Nicknames** and a role above the target.',
              ephemeral: true,
            });
            return;
          }
          throw err;
        }

        await interaction.reply({ embeds: [embed(ctx, 'Nickname set', `${member.user.tag} → **${name}**`, 'success')] });
      },
    },
    {
      name: 'addrole',
      description: 'Add a role to a member',
      module: 'moderation',
      permission: 'mod.roles',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'role', type: 8, required: true },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        const role = interaction.options.getRole('role', true);
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const guildRole = interaction.guild!.roles.cache.get(role.id) ?? await interaction.guild!.roles.fetch(role.id);
        if (!guildRole) { await interaction.reply({ content: 'Role not found.', ephemeral: true }); return; }
        await member.roles.add(guildRole);
        await interaction.reply({ embeds: [embed(ctx, 'Role added', `Gave ${role} to ${member.user.tag}`, 'success')] });
      },
    },
    {
      name: 'removerole',
      description: 'Remove a role from a member',
      module: 'moderation',
      permission: 'mod.roles',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'role', type: 8, required: true },
      ],
      execute: async (ctx, interaction) => {
        const member = await interaction.options.getMember('user') as GuildMember | null;
        const role = interaction.options.getRole('role', true);
        if (!member) { await interaction.reply({ content: 'Member not found.', ephemeral: true }); return; }
        const guildRole = interaction.guild!.roles.cache.get(role.id) ?? await interaction.guild!.roles.fetch(role.id);
        if (!guildRole) { await interaction.reply({ content: 'Role not found.', ephemeral: true }); return; }
        await member.roles.remove(guildRole);
        await interaction.reply({ embeds: [embed(ctx, 'Role removed', `Removed ${role} from ${member.user.tag}`, 'success')] });
      },
    },
  ],

  registerEvents: (ctx) => {
    const spamTracker = new Map<string, number[]>();

    ctx.client.on('messageCreate', async (message) => {
      if (message.author.bot || !message.guild) return;

      // Anti-spam: 5 messages in 3 seconds = suspicious behavior
      const key = `${message.guild.id}:${message.author.id}`;
      const now = Date.now();
      const timestamps = (spamTracker.get(key) ?? []).filter((t) => now - t < 3000);
      timestamps.push(now);
      spamTracker.set(key, timestamps);

      if (timestamps.length >= 5) {
        const member = message.member;
        if (member?.moderatable) {
          await member.timeout(60_000, 'Anti-spam');
          spamTracker.delete(key);
        }
      }

      // Anti-link (basic) — only in guild text channels
      if (message.channel.isTextBased() && 'permissionsFor' in message.channel && message.member) {
        if (/https?:\/\//i.test(message.content) && !message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
          const hasLinkPerm = message.channel.permissionsFor(message.member)?.has(PermissionFlagsBits.ManageMessages);
          if (!hasLinkPerm) {
            await message.delete().catch(() => {});
          }
        }
      }

      // Anti-caps (>70% caps in messages >10 chars)
      if (message.content.length > 10) {
        const caps = message.content.replace(/[^A-Z]/g, '').length;
        const ratio = caps / message.content.replace(/\s/g, '').length;
        if (ratio > 0.7) {
          await message.delete().catch(() => {});
        }
      }
    });

    ctx.client.on('guildMemberAdd', async (member) => {
      // Anti-raid: more than 10 joins in 10 seconds
      const key = member.guild.id;
      const joins = (spamTracker.get(`raid:${key}`) ?? []).filter((t) => Date.now() - t < 10_000);
      joins.push(Date.now());
      spamTracker.set(`raid:${key}`, joins);
      if (joins.length > 10) {
        await member.guild.setVerificationLevel(4).catch(() => {});
      }
    });
  },
};
