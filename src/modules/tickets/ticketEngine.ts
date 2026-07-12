import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits,
  type Guild,
  type TextChannel,
  type User,
  type Client,
} from 'discord.js';
import type { BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { resolveColor } from '../../palette.js';

export interface TicketType {
  id: string;
  label: string;
  emoji?: string;
  description?: string;
  categoryId: string;
  staffRoleIds?: string[];
  welcomeMessage?: string;
}

export interface TicketPanelConfig {
  title: string;
  description: string;
  color?: string;
  image?: string;
  thumbnail?: string;
  footer?: string;
}

export interface TicketConfig {
  staffRoleIds: string[];
  logChannelId: string | null;
  transcriptChannelId: string | null;
  panelChannelId: string | null;
  panelMessageId: string | null;
  maxOpenPerUser: number;
  closeDelaySeconds: number;
  panel: TicketPanelConfig;
  types: TicketType[];
}

const DEFAULT_CONFIG: TicketConfig = {
  staffRoleIds: [],
  logChannelId: null,
  transcriptChannelId: null,
  panelChannelId: null,
  panelMessageId: null,
  maxOpenPerUser: 1,
  closeDelaySeconds: 30,
  panel: {
    title: 'Support Tickets',
    description: 'Select a category below to open a ticket. Our staff will assist you shortly.',
  },
  types: [],
};

export function getTicketConfig(guildId: string): TicketConfig {
  const row = getDb().prepare(`SELECT config FROM ticket_config WHERE guild_id = ?`).get(guildId) as
    | { config: string }
    | undefined;
  if (!row) return { ...DEFAULT_CONFIG, types: [] };
  const parsed = JSON.parse(row.config) as Partial<TicketConfig>;
  return { ...DEFAULT_CONFIG, ...parsed, types: parsed.types ?? [] };
}

export function saveTicketConfig(guildId: string, config: TicketConfig): void {
  getDb()
    .prepare(`INSERT OR REPLACE INTO ticket_config (guild_id, config) VALUES (?, ?)`)
    .run(guildId, JSON.stringify(config));
}

export function getTicketType(config: TicketConfig, typeId: string): TicketType | undefined {
  return config.types.find((t) => t.id === typeId);
}

function resolveEmbedColor(ctx: BotContext, colorKey: string): number {
  return ctx.colors[colorKey] ?? resolveColor(colorKey);
}

export function buildPanelEmbed(ctx: BotContext, panel: TicketPanelConfig): EmbedBuilder {
  const e = new EmbedBuilder()
    .setTitle(panel.title)
    .setDescription(panel.description)
    .setColor(resolveEmbedColor(ctx, panel.color ?? 'primary'));
  if (panel.image) e.setImage(panel.image);
  if (panel.thumbnail) e.setThumbnail(panel.thumbnail);
  if (panel.footer) e.setFooter({ text: panel.footer });
  return e;
}

export function buildPanelComponents(config: TicketConfig): ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] {
  const rows: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] = [];

  if (config.types.length > 0) {
    const select = new StringSelectMenuBuilder()
      .setCustomId('ticket_panel_select')
      .setPlaceholder('Select a ticket category...')
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(
        config.types.slice(0, 25).map((t) => ({
          label: t.label.slice(0, 100),
          value: t.id.slice(0, 100),
          description: t.description?.slice(0, 100),
          emoji: t.emoji ? { name: t.emoji } : undefined,
        })),
      );
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
  } else {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Open Ticket')
          .setStyle(ButtonStyle.Primary)
          .setCustomId('ticket_open:general'),
      ),
    );
  }

  return rows;
}

export function buildTicketControls(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setLabel('Claim').setStyle(ButtonStyle.Success).setCustomId('ticket_claim_btn'),
    new ButtonBuilder().setLabel('Close').setStyle(ButtonStyle.Danger).setCustomId('ticket_close'),
    new ButtonBuilder().setLabel('Transcript').setStyle(ButtonStyle.Secondary).setCustomId('ticket_transcript'),
  );
}

export async function logTicket(ctx: BotContext, guildId: string, message: string): Promise<void> {
  getDb().prepare(`INSERT INTO ticket_logs (guild_id, message) VALUES (?, ?)`).run(guildId, message);
  const config = getTicketConfig(guildId);
  if (!config.logChannelId) return;
  const ch = await ctx.client.channels.fetch(config.logChannelId).catch(() => null);
  if (ch?.isTextBased() && 'send' in ch) {
    const e = new EmbedBuilder()
      .setTitle('Ticket Log')
      .setDescription(message)
      .setColor(ctx.colors.info ?? ctx.colors.primary!);
    await ch.send({ embeds: [e] }).catch(() => {});
  }
}

export async function saveTranscript(client: Client, channelId: string, guildId: string): Promise<string> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || !('messages' in channel)) return 'Could not fetch channel';

  const messages = await channel.messages.fetch({ limit: 100 });
  const lines = [...messages.values()].reverse().map(
    (m) => `[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content || '[embed/attachment]'}`,
  );
  const text = lines.join('\n').slice(0, 1900);

  const config = getTicketConfig(guildId);
  if (config.transcriptChannelId) {
    const logCh = await client.channels.fetch(config.transcriptChannelId).catch(() => null);
    if (logCh?.isTextBased() && 'send' in logCh) {
      await logCh.send({ content: `Transcript for <#${channelId}>:\n\`\`\`\n${text}\n\`\`\`` });
    }
  }
  return text;
}

export async function postOrRefreshPanel(
  ctx: BotContext,
  guildId: string,
  channelId: string,
  panelOverrides?: Partial<TicketPanelConfig>,
): Promise<{ ok: true; channelId: string; updated: boolean } | { ok: false; message: string }> {
  const config = getTicketConfig(guildId);
  if (config.types.length === 0) {
    return { ok: false, message: 'Add at least one ticket type with `/tickets type_add` first.' };
  }

  if (panelOverrides) {
    config.panel = { ...config.panel, ...panelOverrides };
  }

  const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || !('send' in channel)) {
    return { ok: false, message: 'Pick a text channel for the panel.' };
  }

  const payload = {
    embeds: [buildPanelEmbed(ctx, config.panel)],
    components: buildPanelComponents(config),
  };

  let updated = false;
  if (config.panelMessageId && config.panelChannelId === channelId) {
    const edited = await channel.messages.edit(config.panelMessageId, payload).catch(() => null);
    if (edited) updated = true;
  }

  if (!updated) {
    const msg = await channel.send(payload);
    config.panelMessageId = msg.id;
  }

  config.panelChannelId = channelId;
  saveTicketConfig(guildId, config);
  return { ok: true, channelId, updated };
}

export async function refreshPanelIfPosted(ctx: BotContext, guildId: string): Promise<void> {
  const config = getTicketConfig(guildId);
  if (!config.panelChannelId) return;
  await postOrRefreshPanel(ctx, guildId, config.panelChannelId);
}

export async function validateCategory(client: Client, categoryId: string): Promise<string | null> {
  const ch = await client.channels.fetch(categoryId).catch(() => null);
  if (!ch) return 'Category not found.';
  if (ch.type !== ChannelType.GuildCategory) {
    return 'That is a text channel — pick a **category folder** (not a #channel).';
  }
  return null;
}

export function countOpenTickets(guildId: string, userId: string): number {
  const row = getDb()
    .prepare(`SELECT COUNT(*) as c FROM tickets WHERE guild_id = ? AND user_id = ? AND status = 'open'`)
    .get(guildId, userId) as { c: number };
  return row.c;
}

export async function createTicket(
  ctx: BotContext,
  guild: Guild,
  user: User,
  typeId: string,
): Promise<{ ok: true; channel: TextChannel } | { ok: false; message: string }> {
  const config = getTicketConfig(guild.id);
  const type = getTicketType(config, typeId);

  if (!type && typeId !== 'general') {
    return { ok: false, message: 'That ticket category no longer exists. Ask an admin to refresh the panel.' };
  }

  const openCount = countOpenTickets(guild.id, user.id);
  if (openCount >= config.maxOpenPerUser) {
    return { ok: false, message: `You already have ${openCount} open ticket(s). Close one before opening another.` };
  }

  const categoryId = type?.categoryId;
  if (!categoryId) {
    return { ok: false, message: 'No ticket category configured. Use `/tickets type_add` first.' };
  }

  const category = await guild.channels.fetch(categoryId).catch(() => null);
  if (!category || category.type !== ChannelType.GuildCategory) {
    return { ok: false, message: 'Ticket category channel is missing. Reconfigure with `/tickets type_add`.' };
  }

  const staffRoles = [...config.staffRoleIds, ...(type?.staffRoleIds ?? [])];
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles] },
    {
      id: ctx.client.user!.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels],
    },
  ];
  for (const roleId of [...new Set(staffRoles)]) {
    overwrites.push({ id: roleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
  }

  const slug = (type?.id ?? 'general').slice(0, 12);
  const channel = await guild.channels.create({
    name: `ticket-${slug}-${user.username}`.slice(0, 100).toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    type: ChannelType.GuildText,
    parent: categoryId,
    permissionOverwrites: overwrites,
    topic: `Ticket for ${user.tag} | ${type?.label ?? 'General'}`,
  });

  const result = getDb()
    .prepare(`INSERT INTO tickets (guild_id, channel_id, user_id, department) VALUES (?, ?, ?, ?)`)
    .run(guild.id, channel.id, user.id, type?.id ?? 'general');
  const ticketId = result.lastInsertRowid;

  await logTicket(ctx, guild.id, `Ticket #${ticketId} opened by ${user.tag} — **${type?.label ?? 'General'}**`);

  const welcome =
    type?.welcomeMessage ??
    `Hello ${user}! Staff will be with you shortly.\n\n**Category:** ${type?.label ?? 'General'}\n**Opened by:** ${user}\n\nUse the buttons below to manage this ticket.`;
  const e = new EmbedBuilder()
    .setTitle('Ticket Opened')
    .setDescription(welcome)
    .setColor(ctx.colors.success ?? ctx.colors.primary!);

  await channel.send({ embeds: [e], components: [buildTicketControls()] });

  return { ok: true, channel };
}

export async function closeTicket(
  ctx: BotContext,
  channelId: string,
  guildId: string,
  closedBy: string,
  reason = 'Closed',
  withRating = true,
): Promise<{ ok: true; ticketId: number } | { ok: false; message: string }> {
  const row = getDb()
    .prepare(`SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'`)
    .get(channelId) as { id: number } | undefined;
  if (!row) return { ok: false, message: 'Not a ticket channel.' };

  const config = getTicketConfig(guildId);
  await saveTranscript(ctx.client, channelId, guildId);
  getDb()
    .prepare(`UPDATE tickets SET status = 'closed', closed_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), row.id);
  await logTicket(ctx, guildId, `Ticket #${row.id} closed by ${closedBy}: ${reason}`);

  const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
  if (channel?.isTextBased() && 'send' in channel) {
    const components = withRating
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            ...[1, 2, 3, 4, 5].map((n) =>
              new ButtonBuilder()
                .setLabel(`${n}★`)
                .setStyle(ButtonStyle.Secondary)
                .setCustomId(`ticket_rate:${row.id}:${n}`),
            ),
          ),
        ]
      : [];

    const e = new EmbedBuilder()
      .setTitle('Ticket Closed')
      .setDescription(`${reason}\n\nThis channel deletes in **${config.closeDelaySeconds}s**.`)
      .setColor(ctx.colors.warning ?? ctx.colors.primary!);
    await channel.send({ embeds: [e], components });

    setTimeout(() => channel.delete().catch(() => {}), config.closeDelaySeconds * 1000);
  }

  return { ok: true, ticketId: row.id };
}

export function slugifyTypeId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}
