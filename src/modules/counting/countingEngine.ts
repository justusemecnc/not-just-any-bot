import type { GuildTextBasedChannel, Message, TextBasedChannel } from 'discord.js';
import type { BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';

export interface CountingChannel {
  guild_id: string;
  channel_id: string;
  next_number: number;
  last_user_id: string | null;
  last_count_at: string | null;
  last_by_bot: number;
  timeout_minutes: number;
}

const DEFAULT_TIMEOUT = 5;
const WARN_DELETE_MS = 3000;

const botDeleting = new Set<string>();
const channelLocks = new Map<string, Promise<void>>();

function markBotDeleting(id: string): void {
  botDeleting.add(id);
  setTimeout(() => botDeleting.delete(id), 10_000);
}

export function isBotDeleting(id: string): boolean {
  return botDeleting.has(id);
}

async function withChannelLock(channelId: string, fn: () => Promise<void>): Promise<void> {
  const prev = channelLocks.get(channelId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  channelLocks.set(channelId, next);
  await next;
}

export function getCountingChannel(guildId: string, channelId: string): CountingChannel | null {
  const row = getDb()
    .prepare(`SELECT * FROM counting_channels WHERE guild_id = ? AND channel_id = ?`)
    .get(guildId, channelId) as CountingChannel | undefined;
  return row ?? null;
}

export function getGuildCountingChannels(guildId: string): CountingChannel[] {
  return getDb()
    .prepare(`SELECT * FROM counting_channels WHERE guild_id = ?`)
    .all(guildId) as CountingChannel[];
}

export function getAllCountingChannels(): CountingChannel[] {
  return getDb().prepare(`SELECT * FROM counting_channels`).all() as CountingChannel[];
}

export function setCountingChannel(guildId: string, channelId: string, timeoutMinutes = DEFAULT_TIMEOUT): void {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO counting_channels
       (guild_id, channel_id, next_number, last_user_id, last_count_at, last_by_bot, timeout_minutes)
       VALUES (?, ?, 1, NULL, NULL, 0, ?)`,
    )
    .run(guildId, channelId, timeoutMinutes);
}

export function removeCountingChannel(guildId: string, channelId: string): void {
  getDb().prepare(`DELETE FROM counting_channels WHERE guild_id = ? AND channel_id = ?`).run(guildId, channelId);
}

export function resetCountingChannel(guildId: string, channelId: string, startAt = 1): void {
  getDb()
    .prepare(
      `UPDATE counting_channels
       SET next_number = ?, last_user_id = NULL, last_count_at = NULL, last_by_bot = 0
       WHERE guild_id = ? AND channel_id = ?`,
    )
    .run(startAt, guildId, channelId);
}

export function setCountingTimeout(guildId: string, channelId: string, minutes: number): void {
  getDb()
    .prepare(`UPDATE counting_channels SET timeout_minutes = ? WHERE guild_id = ? AND channel_id = ?`)
    .run(minutes, guildId, channelId);
}

function updateState(
  guildId: string,
  channelId: string,
  nextNumber: number,
  lastUserId: string | null,
  lastByBot: boolean,
): void {
  getDb()
    .prepare(
      `UPDATE counting_channels
       SET next_number = ?, last_user_id = ?, last_count_at = ?, last_by_bot = ?
       WHERE guild_id = ? AND channel_id = ?`,
    )
    .run(nextNumber, lastUserId, new Date().toISOString(), lastByBot ? 1 : 0, guildId, channelId);
}

export function parseCount(content: string): number | null {
  const trimmed = content.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  return n;
}

async function fetchRecentMessages(channel: TextBasedChannel): Promise<Message[]> {
  const collected: Message[] = [];
  let before: string | undefined;

  for (let page = 0; page < 20; page++) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (batch.size === 0) break;
    collected.push(...batch.values());
    before = batch.last()!.id;
    if (batch.size < 100) break;
  }

  return collected;
}

async function sendTempWarning(channel: GuildTextBasedChannel, text: string): Promise<void> {
  const warn = await channel.send(text);
  setTimeout(() => {
    warn.delete().catch(() => channel.messages.delete(warn.id).catch(() => {}));
  }, WARN_DELETE_MS);
}

async function failWrongNumber(message: Message, expected: number): Promise<void> {
  const ch = message.channel as GuildTextBasedChannel;

  markBotDeleting(message.id);
  try {
    await message.delete();
  } catch {
    // shrug
  }

  await sendTempWarning(ch, `Wrong number — send **${expected}** next.`);
}

async function failSamePerson(ctx: BotContext, message: Message, expected: number): Promise<void> {
  const ch = message.channel as GuildTextBasedChannel;

  markBotDeleting(message.id);
  try {
    await message.delete();
  } catch {
    // shrug
  }

  await sendTempWarning(ch, `Same person twice — someone else needs to type **${expected}**.`);
}

export async function handleCountingMessage(ctx: BotContext, message: Message): Promise<void> {
  if (!message.guild || message.author.bot) return;
  if (!message.channel.isTextBased() || message.channel.isDMBased()) return;

  const state = getCountingChannel(message.guild.id, message.channel.id);
  if (!state) return;

  const count = parseCount(message.content);
  if (count === null) return;

  await withChannelLock(message.channel.id, async () => {
    const fresh = getCountingChannel(message.guild!.id, message.channel.id);
    if (!fresh) return;

    const expected = fresh.next_number;

    if (count !== expected) {
      await failWrongNumber(message, expected);
      return;
    }

    if (!fresh.last_by_bot && fresh.last_user_id === message.author.id) {
      await failSamePerson(ctx, message, expected);
      return;
    }

    updateState(message.guild!.id, message.channel.id, expected + 1, message.author.id, false);
  });
}

export async function rebuildCountingState(ctx: BotContext, guildId: string, channelId: string): Promise<void> {
  const state = getCountingChannel(guildId, channelId);
  if (!state) return;

  const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return;

  await withChannelLock(channelId, async () => {
    const botId = ctx.client.user!.id;
    const collected = await fetchRecentMessages(channel);
    collected.sort((a, b) => a.createdTimestamp - b.createdTimestamp);

    let expected = 1;
    let lastUserId: string | null = null;
    let lastByBot = false;
    let lastCountAt: string | null = null;

    for (const msg of collected) {
      if (msg.author.bot && msg.author.id !== botId) continue;

      const n = parseCount(msg.content);
      if (n === null) continue;

      if (n !== expected) {
        continue;
      }

      if (!lastByBot && lastUserId === msg.author.id) {
        continue;
      }

      lastUserId = msg.author.id;
      lastByBot = msg.author.id === botId;
      lastCountAt = msg.createdAt.toISOString();
      expected = n + 1;
    }

    getDb()
      .prepare(
        `UPDATE counting_channels
         SET next_number = ?, last_user_id = ?, last_count_at = ?, last_by_bot = ?
         WHERE guild_id = ? AND channel_id = ?`,
      )
      .run(expected, lastUserId, lastCountAt, lastByBot ? 1 : 0, guildId, channelId);
  });
}

async function sendBotCount(ctx: BotContext, state: CountingChannel): Promise<void> {
  await forceSendNextCount(ctx, state.guild_id, state.channel_id);
}

export async function forceSendNextCount(ctx: BotContext, guildId: string, channelId: string): Promise<number> {
  const state = getCountingChannel(guildId, channelId);
  if (!state) throw new Error('not_configured');

  const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) throw new Error('no_channel');

  const number = state.next_number;
  await channel.send(String(number));
  updateState(guildId, channelId, number + 1, ctx.client.user!.id, true);
  return number;
}

export function scheduleCountingRescue(ctx: BotContext): () => void {
  const interval = setInterval(async () => {
    const now = Date.now();

    for (const state of getAllCountingChannels()) {
      if (state.last_by_bot) continue;
      if (!state.last_user_id || !state.last_count_at) continue;

      const elapsed = now - new Date(state.last_count_at).getTime();
      const timeoutMs = state.timeout_minutes * 60 * 1000;
      if (elapsed < timeoutMs) continue;

      try {
        await sendBotCount(ctx, state);
      } catch {
        // channel gone or perms — skip until next tick
      }
    }
  }, 60_000);

  return () => clearInterval(interval);
}
