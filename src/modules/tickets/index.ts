import { ChannelType, EmbedBuilder, MessageFlags } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import {
  getTicketConfig,
  saveTicketConfig,
  createTicket,
  closeTicket,
  saveTranscript,
  logTicket,
  slugifyTypeId,
  postOrRefreshPanel,
  refreshPanelIfPosted,
  validateCategory,
} from './ticketEngine.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

async function handlePanelPost(
  ctx: BotContext,
  guildId: string,
  channelId: string,
  overrides?: { title?: string | null; description?: string | null; color?: string | null; image?: string | null; thumbnail?: string | null; footer?: string | null },
): Promise<{ ok: true; updated: boolean } | { ok: false; message: string }> {
  const panelOverrides: Record<string, string> = {};
  if (overrides?.title) panelOverrides.title = overrides.title;
  if (overrides?.description) panelOverrides.description = overrides.description;
  if (overrides?.color) panelOverrides.color = overrides.color;
  if (overrides?.image) panelOverrides.image = overrides.image;
  if (overrides?.thumbnail) panelOverrides.thumbnail = overrides.thumbnail;
  if (overrides?.footer) panelOverrides.footer = overrides.footer;

  const result = await postOrRefreshPanel(ctx, guildId, channelId, Object.keys(panelOverrides).length ? panelOverrides : undefined);
  if (!result.ok) return result;
  return { ok: true, updated: result.updated };
}

export const ticketsModule: ModuleDefinition = {
  name: 'tickets',
  description: 'Support ticket system',

  slashCommands: [
    {
      name: 'config',
      description: 'Configure ticket system settings',
      module: 'tickets',
      permission: 'admin.tickets',
      guildOnly: true,
      options: [
        { name: 'log_channel', description: 'Channel for ticket logs', type: 7, required: false },
        { name: 'transcript_channel', description: 'Channel for transcripts', type: 7, required: false },
        { name: 'staff_role', description: 'Global staff role', type: 8, required: false },
        { name: 'max_open', description: 'Max open tickets per user', type: 4, required: false },
        { name: 'close_delay', description: 'Seconds before channel deletes on close', type: 4, required: false },
      ],
      execute: async (ctx, interaction) => {
        const config = getTicketConfig(interaction.guild!.id);
        const logCh = interaction.options.getChannel('log_channel');
        const transcriptCh = interaction.options.getChannel('transcript_channel');
        const staffRole = interaction.options.getRole('staff_role');
        const maxOpen = interaction.options.getInteger('max_open');
        const closeDelay = interaction.options.getInteger('close_delay');

        if (logCh) config.logChannelId = logCh.id;
        if (transcriptCh) config.transcriptChannelId = transcriptCh.id;
        if (staffRole && !config.staffRoleIds.includes(staffRole.id)) config.staffRoleIds.push(staffRole.id);
        if (maxOpen !== null) config.maxOpenPerUser = Math.max(1, Math.min(maxOpen, 5));
        if (closeDelay !== null) config.closeDelaySeconds = Math.max(5, Math.min(closeDelay, 300));

        saveTicketConfig(interaction.guild!.id, config);
        await interaction.reply({
          embeds: [
            embed(
              ctx,
              'Ticket Config',
              [
                `**Log channel:** ${config.logChannelId ? `<#${config.logChannelId}>` : 'not set'}`,
                `**Transcript channel:** ${config.transcriptChannelId ? `<#${config.transcriptChannelId}>` : 'not set'}`,
                `**Staff roles:** ${config.staffRoleIds.length ? config.staffRoleIds.map((id) => `<@&${id}>`).join(', ') : 'none'}`,
                `**Max open/user:** ${config.maxOpenPerUser}`,
                `**Close delay:** ${config.closeDelaySeconds}s`,
                `**Ticket types:** ${config.types.length}`,
              ].join('\n'),
              'success',
            ),
          ],
          ephemeral: true,
        });
      },
    },
    {
      name: 'type_add',
      description: 'Add a ticket category (select menu option)',
      module: 'tickets',
      permission: 'admin.tickets',
      guildOnly: true,
      options: [
        { name: 'label', description: 'Display name e.g. Billing Support', type: 3, required: true },
        { name: 'category', description: 'Category folder where ticket channels are created', type: 7, required: true, channel_types: [4] },
        { name: 'post_channel', description: 'Text channel to post/update the panel embed', type: 7, required: false, channel_types: [0, 5] },
        { name: 'id', description: 'Internal ID (auto from label if omitted)', type: 3, required: false },
        { name: 'emoji', description: 'Emoji for the select option', type: 3, required: false },
        { name: 'description', description: 'Short description in select menu', type: 3, required: false },
        { name: 'staff_role', description: 'Extra staff role for this type only', type: 8, required: false },
        { name: 'welcome', description: 'Custom welcome message in new tickets', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const label = interaction.options.getString('label', true);
        const category = interaction.options.getChannel('category', true);
        const postChannel = interaction.options.getChannel('post_channel');
        const typeId = interaction.options.getString('id') ?? slugifyTypeId(label);
        const emoji = interaction.options.getString('emoji') ?? undefined;
        const description = interaction.options.getString('description') ?? undefined;
        const staffRole = interaction.options.getRole('staff_role');
        const welcome = interaction.options.getString('welcome') ?? undefined;

        const catErr = await validateCategory(ctx.client, category.id);
        if (catErr) {
          await interaction.reply({ content: catErr, ephemeral: true });
          return;
        }

        const config = getTicketConfig(interaction.guild!.id);
        if (config.types.length >= 25) {
          await interaction.reply({ content: 'Max 25 ticket types (Discord select menu limit).', ephemeral: true });
          return;
        }
        if (config.types.some((t) => t.id === typeId)) {
          await interaction.reply({ content: `Type \`${typeId}\` already exists. Use a different id.`, ephemeral: true });
          return;
        }

        config.types.push({
          id: typeId,
          label,
          emoji,
          description,
          categoryId: category.id,
          staffRoleIds: staffRole ? [staffRole.id] : [],
          welcomeMessage: welcome,
        });
        saveTicketConfig(interaction.guild!.id, config);

        let panelNote = 'Use `/tickets post` to publish the panel.';
        if (postChannel) {
          const posted = await handlePanelPost(ctx, interaction.guild!.id, postChannel.id);
          panelNote = posted.ok
            ? `Panel ${posted.updated ? 'updated' : 'posted'} in ${postChannel} with **${config.types.length}** options.`
            : `Type saved but panel failed: ${posted.message}`;
        } else if (config.panelChannelId) {
          await refreshPanelIfPosted(ctx, interaction.guild!.id);
          panelNote = `Panel updated in <#${config.panelChannelId}> — now **${config.types.length}** options in the dropdown.`;
        }

        await interaction.reply({
          embeds: [
            embed(
              ctx,
              'Ticket Type Added',
              `**${emoji ?? ''} ${label}** (\`${typeId}\`)\n**Tickets go under category:** ${category.name}\n\n${panelNote}`,
              'success',
            ),
          ],
          ephemeral: true,
        });
      },
    },
    {
      name: 'type_remove',
      description: 'Remove a ticket category',
      module: 'tickets',
      permission: 'admin.tickets',
      guildOnly: true,
      options: [{ name: 'id', description: 'Type ID to remove', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const id = interaction.options.getString('id', true);
        const config = getTicketConfig(interaction.guild!.id);
        const before = config.types.length;
        config.types = config.types.filter((t) => t.id !== id);
        if (config.types.length === before) {
          await interaction.reply({ content: `No type with id \`${id}\`. Use \`/tickets type_list\`.`, ephemeral: true });
          return;
        }
        saveTicketConfig(interaction.guild!.id, config);
        await refreshPanelIfPosted(ctx, interaction.guild!.id);
        await interaction.reply({ embeds: [embed(ctx, 'Type Removed', `Removed \`${id}\`. Panel updated if posted.`, 'success')], ephemeral: true });
      },
    },
    {
      name: 'type_list',
      description: 'List all ticket categories',
      module: 'tickets',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const config = getTicketConfig(interaction.guild!.id);
        const lines = config.types.length
          ? await Promise.all(
              config.types.map(async (t) => {
                const ch = await ctx.client.channels.fetch(t.categoryId).catch(() => null);
                const kind = ch?.type === ChannelType.GuildCategory ? '📁 category' : '⚠️ NOT a category';
                const chName = ch && 'name' in ch ? ch.name : 'missing';
                return `${t.emoji ?? '•'} **${t.label}** (\`${t.id}\`)\n  → ${kind}: **${chName}**${t.description ? `\n  ${t.description}` : ''}`;
              }),
            )
          : ['No types yet. Add one with `/tickets type_add`'];
        const panel = config.panelChannelId ? `\n\n**Panel:** <#${config.panelChannelId}> (${config.types.length} dropdown options)` : '\n\n**Panel:** not posted — use `/tickets post`';
        await interaction.reply({ embeds: [embed(ctx, 'Ticket Types', lines.join('\n') + panel)], ephemeral: true });
      },
    },
    {
      name: 'post',
      description: 'Post or refresh the ticket panel with dropdown menu',
      module: 'tickets',
      permission: 'admin.tickets',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Text channel for the panel embed', type: 7, required: true, channel_types: [0, 5] },
        { name: 'title', description: 'Panel embed title', type: 3, required: false },
        { name: 'description', description: 'Panel embed description', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const config = getTicketConfig(interaction.guild!.id);
        if (config.types.length === 0) {
          await interaction.reply({ content: 'Add types first: `/tickets type_add`', ephemeral: true });
          return;
        }

        const result = await handlePanelPost(ctx, interaction.guild!.id, channel.id, {
          title: interaction.options.getString('title'),
          description: interaction.options.getString('description'),
        });
        if (!result.ok) {
          await interaction.reply({ content: result.message, ephemeral: true });
          return;
        }

        await interaction.reply({
          embeds: [
            embed(
              ctx,
              result.updated ? 'Panel Updated' : 'Panel Posted',
              `${channel} now has a dropdown with **${config.types.length}** ticket options.\n\nAdd more types with \`/tickets type_add\` — the panel auto-updates.`,
              'success',
            ),
          ],
          ephemeral: true,
        });
      },
    },
    {
      name: 'panel',
      description: 'Post ticket panel (full embed options)',
      module: 'tickets',
      permission: 'admin.tickets',
      guildOnly: true,
      options: [
        { name: 'channel', description: 'Text channel to post the panel in', type: 7, required: true, channel_types: [0, 5] },
        { name: 'title', description: 'Panel embed title', type: 3, required: false },
        { name: 'description', description: 'Panel embed description', type: 3, required: false },
        { name: 'color', description: 'Embed color key e.g. primary, blue', type: 3, required: false },
        { name: 'image', description: 'Large embed image URL', type: 3, required: false },
        { name: 'thumbnail', description: 'Top-right thumbnail URL', type: 3, required: false },
        { name: 'footer', description: 'Footer text', type: 3, required: false },
      ],
      execute: async (ctx, interaction) => {
        const channel = interaction.options.getChannel('channel', true);
        const config = getTicketConfig(interaction.guild!.id);
        if (config.types.length === 0) {
          await interaction.reply({ content: 'Add types first: `/tickets type_add`', ephemeral: true });
          return;
        }

        const result = await handlePanelPost(ctx, interaction.guild!.id, channel.id, {
          title: interaction.options.getString('title'),
          description: interaction.options.getString('description'),
          color: interaction.options.getString('color'),
          image: interaction.options.getString('image'),
          thumbnail: interaction.options.getString('thumbnail'),
          footer: interaction.options.getString('footer'),
        });
        if (!result.ok) {
          await interaction.reply({ content: result.message, ephemeral: true });
          return;
        }

        await interaction.reply({
          embeds: [
            embed(
              ctx,
              result.updated ? 'Panel Updated' : 'Panel Posted',
              `${channel} — dropdown has **${config.types.length}** options.`,
              'success',
            ),
          ],
          ephemeral: true,
        });
      },
    },
    {
      name: 'close',
      description: 'Close current ticket',
      module: 'tickets',
      guildOnly: true,
      options: [{ name: 'reason', description: 'Close reason', type: 3, required: false }],
      execute: async (ctx, interaction) => {
        const reason = interaction.options.getString('reason') ?? 'Closed by staff';
        const result = await closeTicket(ctx, interaction.channelId!, interaction.guild!.id, interaction.user.tag, reason);
        if (!result.ok) {
          await interaction.reply({ content: result.message, ephemeral: true });
          return;
        }
        await interaction.reply({ embeds: [embed(ctx, 'Closing', reason, 'warning')] });
      },
    },
    {
      name: 'claim',
      description: 'Claim a ticket',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const row = getDb()
          .prepare(`SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'`)
          .get(interaction.channelId) as { id: number } | undefined;
        if (!row) {
          await interaction.reply({ content: 'Not a ticket channel.', ephemeral: true });
          return;
        }
        getDb().prepare(`UPDATE tickets SET claimed_by = ? WHERE id = ?`).run(interaction.user.id, row.id);
        await logTicket(ctx, interaction.guild!.id, `Ticket #${row.id} claimed by ${interaction.user.tag}`);
        await interaction.reply({ embeds: [embed(ctx, 'Ticket Claimed', `Claimed by ${interaction.user}`, 'success')] });
      },
    },
    {
      name: 'transfer',
      description: 'Transfer ticket to another staff member',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      options: [{ name: 'staff', description: 'Staff member', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const staff = interaction.options.getUser('staff', true);
        getDb().prepare(`UPDATE tickets SET claimed_by = ? WHERE channel_id = ?`).run(staff.id, interaction.channelId);
        await logTicket(ctx, interaction.guild!.id, `Ticket transferred to ${staff.tag} by ${interaction.user.tag}`);
        await interaction.reply({ embeds: [embed(ctx, 'Transferred', `Ticket handed to ${staff}`, 'success')] });
      },
    },
    {
      name: 'rename',
      description: 'Rename a ticket channel',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      options: [{ name: 'name', description: 'New channel name', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const name = interaction.options.getString('name', true);
        if (interaction.channel?.isTextBased() && 'setName' in interaction.channel) {
          await interaction.channel.setName(name);
          await interaction.reply({ embeds: [embed(ctx, 'Renamed', `Ticket renamed to **${name}**`, 'success')] });
        }
      },
    },
    {
      name: 'priority',
      description: 'Set ticket priority',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      options: [
        {
          name: 'level',
          description: 'Priority level',
          type: 3,
          required: true,
          choices: [
            { name: 'low', value: 'low' },
            { name: 'normal', value: 'normal' },
            { name: 'high', value: 'high' },
            { name: 'urgent', value: 'urgent' },
          ],
        },
      ],
      execute: async (ctx, interaction) => {
        const level = interaction.options.getString('level', true);
        getDb().prepare(`UPDATE tickets SET priority = ? WHERE channel_id = ?`).run(level, interaction.channelId);
        await interaction.reply({ embeds: [embed(ctx, 'Priority Updated', `Set to **${level}**`, 'info')] });
      },
    },
    {
      name: 'reopen',
      description: 'Reopen a closed ticket channel',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const row = getDb().prepare(`SELECT * FROM tickets WHERE channel_id = ?`).get(interaction.channelId) as { id: number } | undefined;
        if (!row) {
          await interaction.reply({ content: 'Not a ticket.', ephemeral: true });
          return;
        }
        getDb().prepare(`UPDATE tickets SET status = 'open' WHERE channel_id = ?`).run(interaction.channelId);
        await logTicket(ctx, interaction.guild!.id, `Ticket #${row.id} reopened by ${interaction.user.tag}`);
        await interaction.reply({ embeds: [embed(ctx, 'Reopened', 'Ticket is open again.', 'success')] });
      },
    },
    {
      name: 'transcript',
      description: 'Save ticket transcript',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const text = await saveTranscript(ctx.client, interaction.channelId!, interaction.guild!.id);
        await interaction.reply({ embeds: [embed(ctx, 'Transcript', text.slice(0, 4000) || 'Empty ticket.')], ephemeral: true });
      },
    },
    {
      name: 'logs',
      description: 'View recent ticket logs',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const rows = getDb()
          .prepare(`SELECT message, created_at FROM ticket_logs WHERE guild_id = ? ORDER BY id DESC LIMIT 10`)
          .all(interaction.guild!.id) as { message: string; created_at: string }[];
        const desc = rows.length ? rows.map((r) => `• ${r.message}`).join('\n') : 'No logs yet.';
        await interaction.reply({ embeds: [embed(ctx, 'Ticket Logs', desc)], ephemeral: true });
      },
    },
    {
      name: 'add',
      description: 'Add a user to the ticket',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      options: [{ name: 'user', description: 'User to add', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        if (interaction.channel?.isTextBased() && 'permissionOverwrites' in interaction.channel) {
          await interaction.channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true });
          await interaction.reply({ embeds: [embed(ctx, 'User Added', `${user} added to ticket.`, 'success')] });
        }
      },
    },
    {
      name: 'remove',
      description: 'Remove a user from the ticket',
      module: 'tickets',
      permission: 'staff.tickets',
      guildOnly: true,
      options: [{ name: 'user', description: 'User to remove', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const row = getDb()
          .prepare(`SELECT user_id FROM tickets WHERE channel_id = ? AND status = 'open'`)
          .get(interaction.channelId) as { user_id: string } | undefined;
        if (row?.user_id === user.id) {
          await interaction.reply({ content: 'Cannot remove the ticket owner.', ephemeral: true });
          return;
        }
        if (interaction.channel?.isTextBased() && 'permissionOverwrites' in interaction.channel) {
          await interaction.channel.permissionOverwrites.delete(user.id);
          await interaction.reply({ embeds: [embed(ctx, 'User Removed', `${user} removed from ticket.`, 'success')] });
        }
      },
    },
  ],

  registerEvents: (ctx) => {
    ctx.client.on('interactionCreate', async (interaction) => {
      if (!interaction.guild) return;

      try {
        if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_panel_select') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const typeId = interaction.values[0]!;
          const result = await createTicket(ctx, interaction.guild, interaction.user, typeId);
          if (!result.ok) {
            await interaction.editReply({ content: result.message });
            return;
          }
          await interaction.editReply({ content: `Ticket created: ${result.channel}` });
          return;
        }

        if (!interaction.isButton()) return;

        if (interaction.customId.startsWith('ticket_rate:')) {
          const [, ticketId, rating] = interaction.customId.split(':');
          getDb().prepare(`UPDATE tickets SET rating = ? WHERE id = ?`).run(parseInt(rating!, 10), parseInt(ticketId!, 10));
          await interaction.reply({ content: `Thanks for rating ${rating}★!`, flags: MessageFlags.Ephemeral });
          return;
        }

        if (interaction.customId === 'ticket_close') {
          await interaction.deferReply();
          const result = await closeTicket(ctx, interaction.channelId!, interaction.guild.id, interaction.user.tag, 'Closed via button');
          if (!result.ok) {
            await interaction.editReply({ content: result.message });
            return;
          }
          await interaction.editReply({ embeds: [embed(ctx, 'Closing', 'Ticket closes shortly.', 'warning')] });
          return;
        }

        if (interaction.customId === 'ticket_transcript') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const text = await saveTranscript(ctx.client, interaction.channelId!, interaction.guild.id);
          await interaction.editReply({ embeds: [embed(ctx, 'Transcript Saved', text.slice(0, 500) || 'Empty.')] });
          return;
        }

        if (interaction.customId.startsWith('ticket_open:')) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const typeId = interaction.customId.split(':')[1] ?? 'general';
          const result = await createTicket(ctx, interaction.guild, interaction.user, typeId);
          if (!result.ok) {
            await interaction.editReply({ content: result.message });
            return;
          }
          await interaction.editReply({ content: `Ticket created: ${result.channel}` });
          return;
        }

        if (interaction.customId === 'ticket_claim_btn') {
          const row = getDb()
            .prepare(`SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'`)
            .get(interaction.channelId) as { id: number } | undefined;
          if (!row) {
            await interaction.reply({ content: 'Not a ticket.', flags: MessageFlags.Ephemeral });
            return;
          }
          getDb().prepare(`UPDATE tickets SET claimed_by = ? WHERE id = ?`).run(interaction.user.id, row.id);
          await logTicket(ctx, interaction.guild.id, `Ticket #${row.id} claimed by ${interaction.user.tag}`);
          await interaction.reply({ embeds: [embed(ctx, 'Claimed', `${interaction.user} claimed this ticket.`, 'success')] });
        }
      } catch (err) {
        const code = (err as { code?: number }).code;
        if (code === 10062) return;
        console.error(`[${ctx.config.id}] ticket interaction failed:`, err);
      }
    });
  },
};
