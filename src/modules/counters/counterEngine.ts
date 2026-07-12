import { ChannelType, type Guild, type VoiceChannel } from 'discord.js';
import { getDb } from '../../database/client.js';
import { formatCounterTemplate, getGuildCounterValues, type CounterType } from '../../utils/counterFormat.js';
import type { BotContext } from '../../commands/types.js';

const lastUpdate = new Map<string, number>();
const UPDATE_COOLDOWN = 600_000; // Discord gets cranky if we rename channels every 5 seconds

export interface CounterRow {
  id: number;
  guild_id: string;
  channel_id: string;
  template: string;
  type: CounterType;
}

export function getCounters(guildId: string): CounterRow[] {
  return getDb().prepare(`SELECT * FROM counter_channels WHERE guild_id = ?`).all(guildId) as CounterRow[];
}

export async function updateGuildCounters(ctx: BotContext, guild: Guild, force = false): Promise<void> {
  const rows = getCounters(guild.id);
  if (!rows.length) return;

  const values = await getGuildCounterValues(guild, ctx.config.timezone);

  for (const row of rows) {
    const key = `${guild.id}:${row.channel_id}`;
    if (!force && Date.now() - (lastUpdate.get(key) ?? 0) < UPDATE_COOLDOWN) continue;

    const channel = await guild.channels.fetch(row.channel_id).catch(() => null);
    if (!channel || (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildCategory)) continue;

    const typeValues = { ...values };
    if (row.type === 'bots') typeValues.members = values.bots;
    if (row.type === 'humans') typeValues.members = values.humans;
    if (row.type === 'online') typeValues.members = values.online;
    if (row.type === 'boosts') typeValues.members = values.boosts;

    const name = formatCounterTemplate(row.template, typeValues);
    if ('setName' in channel && channel.name !== name) {
      await channel.setName(name).catch(() => {});
      lastUpdate.set(key, Date.now());
    }
  }
}

export function scheduleCounterUpdates(ctx: BotContext): () => void {
  const interval = setInterval(async () => {
    for (const guild of ctx.client.guilds.cache.values()) {
      await updateGuildCounters(ctx, guild);
    }
  }, 60_000);

  return () => clearInterval(interval);
}
