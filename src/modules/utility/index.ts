import { EmbedBuilder } from 'discord.js';
import { createHash } from 'crypto';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { formatUptime } from '../../utils/helpers.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

export const utilityModule: ModuleDefinition = {
  name: 'utility',
  description: 'Utility and info commands',

  slashCommands: [
    {
      name: 'serverinfo',
      description: 'Server information',
      module: 'utility',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const g = interaction.guild!;
        await interaction.reply({
          embeds: [embed(ctx, g.name, [
            `**ID:** ${g.id}`,
            `**Owner:** <@${g.ownerId}>`,
            `**Members:** ${g.memberCount}`,
            `**Channels:** ${g.channels.cache.size}`,
            `**Roles:** ${g.roles.cache.size}`,
            `**Created:** <t:${Math.floor(g.createdTimestamp / 1000)}:R>`,
            `**Boosts:** ${g.premiumSubscriptionCount ?? 0}`,
          ].join('\n')).setThumbnail(g.iconURL())],
        });
      },
    },
    {
      name: 'userinfo',
      description: 'User information',
      module: 'utility',
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        const member = interaction.guild ? await interaction.guild.members.fetch(user.id).catch(() => null) : null;
        await interaction.reply({
          embeds: [embed(ctx, user.tag, [
            `**ID:** ${user.id}`,
            `**Created:** <t:${Math.floor(user.createdTimestamp / 1000)}:R>`,
            member ? `**Joined:** <t:${Math.floor(member.joinedTimestamp! / 1000)}:R>` : '',
            member ? `**Roles:** ${member.roles.cache.size - 1}` : '',
          ].filter(Boolean).join('\n')).setThumbnail(user.displayAvatarURL())],
        });
      },
    },
    {
      name: 'avatar',
      description: 'Show user avatar',
      module: 'utility',
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        await interaction.reply({
          embeds: [embed(ctx, `${user.tag}'s Avatar`, '').setImage(user.displayAvatarURL({ size: 4096 }))],
        });
      },
    },
    {
      name: 'snowflake',
      description: 'Decode a Discord snowflake ID',
      module: 'utility',
      options: [{ name: 'id', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const id = interaction.options.getString('id', true);
        const snowflake = BigInt(id);
        const timestamp = Number((snowflake >> 22n) + 1420070400000n);
        await interaction.reply({
          embeds: [embed(ctx, 'Snowflake Decoder', `**ID:** ${id}\n**Created:** <t:${Math.floor(timestamp / 1000)}:F>`)],
        });
      },
    },
    {
      name: 'timestamp',
      description: 'Generate Discord timestamp',
      module: 'utility',
      options: [
        { name: 'time', description: 'e.g. 2025-01-01 or now', type: 3, required: true },
        { name: 'style', type: 3, required: false, choices: [
          { name: 'short time', value: 't' }, { name: 'long time', value: 'T' },
          { name: 'short date', value: 'd' }, { name: 'long date', value: 'D' },
          { name: 'relative', value: 'R' }, { name: 'full', value: 'F' },
        ]},
      ],
      execute: async (ctx, interaction) => {
        const time = interaction.options.getString('time', true);
        const style = interaction.options.getString('style') ?? 'F';
        const ts = time === 'now' ? Math.floor(Date.now() / 1000) : Math.floor(new Date(time).getTime() / 1000);
        await interaction.reply({ content: `<t:${ts}:${style}>\n\`<t:${ts}:${style}>\`` });
      },
    },
    {
      name: 'calc',
      description: 'Calculator',
      module: 'utility',
      options: [{ name: 'expression', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const expr = interaction.options.getString('expression', true);
        // Only numbers and basic ops — we're a bot, not an eval vulnerability demo
        if (!/^[\d\s+\-*/().%]+$/.test(expr)) {
          await interaction.reply({ content: 'Nice try. Math only.', ephemeral: true });
          return;
        }
        try {
          const result = Function(`"use strict"; return (${expr})`)();
          await interaction.reply({ embeds: [embed(ctx, 'Calculator', `${expr} = **${result}**`)] });
        } catch {
          await interaction.reply({ content: 'Invalid expression.', ephemeral: true });
        }
      },
    },
    {
      name: 'remind',
      description: 'Set a reminder',
      module: 'utility',
      options: [
        { name: 'time', description: 'e.g. 10m, 1h', type: 3, required: true },
        { name: 'message', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const timeStr = interaction.options.getString('time', true);
        const message = interaction.options.getString('message', true);
        const match = timeStr.match(/^(\d+)(m|h|d)$/);
        if (!match) { await interaction.reply({ content: 'Use 10m, 1h, 1d', ephemeral: true }); return; }
        const multipliers: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 };
        const remindAt = new Date(Date.now() + parseInt(match[1]!) * multipliers[match[2]!]!).toISOString();
        getDb().prepare(
          `INSERT INTO reminders (user_id, channel_id, message, remind_at) VALUES (?, ?, ?, ?)`,
        ).run(interaction.user.id, interaction.channelId, message, remindAt);
        await interaction.reply({ embeds: [embed(ctx, 'Reminder set', `I'll remind you <t:${Math.floor(new Date(remindAt).getTime() / 1000)}:R>`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'afk',
      description: 'Set AFK status',
      module: 'utility',
      options: [{ name: 'reason', type: 3, required: false }],
      execute: async (ctx, interaction) => {
        const reason = interaction.options.getString('reason') ?? 'AFK';
        getDb().prepare(`INSERT OR REPLACE INTO afk (user_id, guild_id, reason) VALUES (?, ?, ?)`).run(
          interaction.user.id, interaction.guildId ?? 'dm', reason,
        );
        await interaction.reply({ embeds: [embed(ctx, 'AFK', reason, 'info')] });
      },
    },
    {
      name: 'poll',
      description: 'Create a poll',
      module: 'utility',
      options: [
        { name: 'question', type: 3, required: true },
        { name: 'option1', type: 3, required: true },
        { name: 'option2', type: 3, required: true },
        { name: 'option3', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const question = interaction.options.getString('question', true);
        const options = ['option1', 'option2', 'option3']
          .map((k) => interaction.options.getString(k))
          .filter(Boolean) as string[];
        const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
        const desc = options.map((o, i) => `${emojis[i]} ${o}`).join('\n');
        const msg = await interaction.reply({
          embeds: [embed(ctx, `📊 ${question}`, desc)],
          fetchReply: true,
        });
        for (let i = 0; i < options.length; i++) {
          await msg.react(emojis[i]!);
        }
        getDb().prepare(
          `INSERT INTO polls (guild_id, channel_id, message_id, question, options) VALUES (?, ?, ?, ?, ?)`,
        ).run(interaction.guildId ?? 'dm', interaction.channelId, msg.id, question, JSON.stringify(options));
      },
    },
    {
      name: 'suggest',
      description: 'Submit a suggestion',
      module: 'utility',
      guildOnly: true,
      options: [{ name: 'content', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const content = interaction.options.getString('content', true);
        getDb().prepare(`INSERT INTO suggestions (guild_id, user_id, content) VALUES (?, ?, ?)`).run(
          interaction.guild!.id, interaction.user.id, content,
        );
        await interaction.reply({ embeds: [embed(ctx, 'Suggestion submitted', content, 'success')], ephemeral: true });
      },
    },
    {
      name: 'translate',
      description: 'Translate text EN ↔ JP',
      module: 'utility',
      options: [
        { name: 'text', type: 3, required: true },
        { name: 'to', type: 3, required: false, choices: [
          { name: 'English', value: 'en' }, { name: 'Japanese', value: 'ja' },
        ]},
      ],
      execute: async (ctx, interaction) => {
        const text = interaction.options.getString('text', true);
        const to = interaction.options.getString('to') ?? (ctx.config.language === 'en' ? 'ja' : 'en');
        // Stub — wire a real API later. For now, honest about it.
        await interaction.reply({
          embeds: [embed(ctx, 'Translate', `**${to.toUpperCase()}:** [${text}] — translation API not wired yet.`, 'info')],
        });
      },
    },
    {
      name: 'uuid',
      description: 'Generate a UUID',
      module: 'utility',
      execute: async (ctx, interaction) => {
        const uuid = crypto.randomUUID();
        await interaction.reply({ content: uuid });
      },
    },
    {
      name: 'base64',
      description: 'Encode or decode base64',
      module: 'utility',
      options: [
        { name: 'action', type: 3, required: true, choices: [
          { name: 'encode', value: 'encode' }, { name: 'decode', value: 'decode' },
        ]},
        { name: 'text', type: 3, required: true },
      ],
      execute: async (ctx, interaction) => {
        const action = interaction.options.getString('action', true);
        const text = interaction.options.getString('text', true);
        try {
          const result = action === 'encode'
            ? Buffer.from(text).toString('base64')
            : Buffer.from(text, 'base64').toString('utf-8');
          await interaction.reply({ content: result.slice(0, 2000) });
        } catch {
          await interaction.reply({ content: 'Invalid input.', ephemeral: true });
        }
      },
    },
    {
      name: 'roleinfo',
      description: 'Show role information',
      module: 'utility',
      guildOnly: true,
      options: [{ name: 'role', type: 8, required: true }],
      execute: async (ctx, interaction) => {
        const roleOpt = interaction.options.getRole('role', true);
        const role = await interaction.guild!.roles.fetch(roleOpt.id);
        if (!role) { await interaction.reply({ content: 'Role not found.', ephemeral: true }); return; }
        await interaction.reply({
          embeds: [embed(ctx, role.name, [
            `**ID:** ${role.id}`,
            `**Color:** ${role.hexColor}`,
            `**Members:** ${role.members.size}`,
            `**Mentionable:** ${role.mentionable}`,
            `**Hoisted:** ${role.hoist}`,
            `**Created:** <t:${Math.floor(role.createdTimestamp / 1000)}:R>`,
          ].join('\n'))],
        });
      },
    },
    {
      name: 'channelinfo',
      description: 'Show channel information',
      module: 'utility',
      guildOnly: true,
      options: [{ name: 'channel', type: 7, required: false }],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel') ?? interaction.channel!;
        const name = 'name' in channel ? channel.name : 'DM';
        const created = ('createdTimestamp' in channel && channel.createdTimestamp) ? channel.createdTimestamp : Date.now();
        await interaction.reply({
          embeds: [embed(ctx, name ?? 'Channel', [
            `**ID:** ${channel.id}`,
            `**Type:** ${channel.type}`,
            `**Created:** <t:${Math.floor(created / 1000)}:R>`,
          ].join('\n'))],
        });
      },
    },
    {
      name: 'botinfo',
      description: 'Show bot information',
      module: 'utility',
      execute: async (ctx, interaction) => {
        const bot = ctx.client.user!;
        await interaction.reply({
          embeds: [embed(ctx, bot.tag, [
            `**ID:** ${bot.id}`,
            `**Servers:** ${ctx.client.guilds.cache.size}`,
            `**Ping:** ${ctx.client.ws.ping}ms`,
            `**Uptime:** <t:${Math.floor(ctx.startedAt / 1000)}:R>`,
          ].join('\n')).setThumbnail(bot.displayAvatarURL())],
        });
      },
    },
    {
      name: 'membercount',
      description: 'Show server member count',
      module: 'utility',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const g = interaction.guild!;
        await interaction.reply({
          embeds: [embed(ctx, 'Member Count', `**${g.name}** has **${g.memberCount}** members.`)],
        });
      },
    },
    {
      name: 'permissions',
      description: 'View member permissions',
      module: 'utility',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const member = (await interaction.options.getMember('user')) ?? interaction.member;
        if (!member || typeof member.permissions === 'string') {
          await interaction.reply({ content: 'Member not found.', ephemeral: true });
          return;
        }
        const perms = member.permissions.toArray().slice(0, 20).join(', ') || 'None';
        await interaction.reply({ embeds: [embed(ctx, 'Permissions', perms)] });
      },
    },
    {
      name: 'hash',
      description: 'Hash text with SHA-256',
      module: 'utility',
      options: [{ name: 'text', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const text = interaction.options.getString('text', true);
        const hash = createHash('sha256').update(text).digest('hex');
        await interaction.reply({ content: hash });
      },
    },
    {
      name: 'color',
      description: 'Preview a hex color',
      module: 'utility',
      options: [{ name: 'hex', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const hex = interaction.options.getString('hex', true).replace('#', '');
        const num = parseInt(hex, 16);
        if (isNaN(num)) { await interaction.reply({ content: 'Invalid hex.', ephemeral: true }); return; }
        await interaction.reply({ embeds: [new EmbedBuilder().setTitle(`#${hex}`).setColor(num)] });
      },
    },
    {
      name: 'invite',
      description: 'Get bot invite link',
      module: 'utility',
      execute: async (ctx, interaction) => {
        const id = ctx.client.user!.id;
        const url = `https://discord.com/api/oauth2/authorize?client_id=${id}&permissions=8&scope=bot%20applications.commands`;
        await interaction.reply({ content: url });
      },
    },
    {
      name: 'banner',
      description: 'Show user banner',
      module: 'utility',
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        const full = await user.fetch(true);
        if (!full.banner) { await interaction.reply({ content: 'No banner.', ephemeral: true }); return; }
        await interaction.reply({
          embeds: [embed(ctx, `${user.tag}'s Banner`, '').setImage(full.bannerURL({ size: 4096 })!)],
        });
      },
    },
    {
      name: 'servericon',
      description: 'Show server icon',
      module: 'utility',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const icon = interaction.guild!.iconURL({ size: 4096 });
        if (!icon) { await interaction.reply({ content: 'No server icon.', ephemeral: true }); return; }
        await interaction.reply({
          embeds: [embed(ctx, `${interaction.guild!.name} Icon`, '').setImage(icon)],
        });
      },
    },
  ],

  registerEvents: (ctx) => {
    ctx.client.on('messageCreate', async (message) => {
      if (message.author.bot || !message.guild) return;

      const mention = message.mentions.users.first();
      if (mention) {
        const row = getDb().prepare(`SELECT reason FROM afk WHERE user_id = ?`).get(mention.id) as { reason: string } | undefined;
        if (row) {
          await message.reply(`${mention.tag} is AFK: ${row.reason}`);
        }
      }

      if (message.content.toLowerCase() === 'afk back' || message.content.toLowerCase() === `${ctx.config.prefix}back`) {
        getDb().prepare(`DELETE FROM afk WHERE user_id = ?`).run(message.author.id);
      }
    });

    // Reminder checker runs every 30s — sleeps are for quitters
    setInterval(async () => {
      const due = getDb().prepare(`SELECT * FROM reminders WHERE remind_at <= ?`).all(new Date().toISOString()) as {
        id: number; user_id: string; channel_id: string; message: string;
      }[];
      for (const r of due) {
        const channel = await ctx.client.channels.fetch(r.channel_id).catch(() => null);
        if (channel?.isTextBased() && 'send' in channel) {
          await channel.send(`<@${r.user_id}> Reminder: ${r.message}`);
        }
        getDb().prepare(`DELETE FROM reminders WHERE id = ?`).run(r.id);
      }
    }, 30_000);
  },
};
