export type CounterType = 'members' | 'bots' | 'humans' | 'online' | 'boosts' | 'date' | 'time';

export interface CounterValues {
  members: number;
  bots: number;
  humans: number;
  online: number;
  boosts: number;
  date: string;
  time: string;
}

export function formatCounterTemplate(template: string, values: CounterValues): string {
  const count = values.members;
  return template
    .replace(/%d/g, String(count))
    .replace(/\{count\}/gi, String(count))
    .replace(/\{members\}/gi, String(values.members))
    .replace(/\{bots\}/gi, String(values.bots))
    .replace(/\{humans\}/gi, String(values.humans))
    .replace(/\{online\}/gi, String(values.online))
    .replace(/\{boosts\}/gi, String(values.boosts))
    .replace(/\{date\}/gi, values.date)
    .replace(/\{time\}/gi, values.time)
    .slice(0, 100);
}

export function formatDateTime(timezone: string): { date: string; time: string } {
  const now = new Date();
  const date = now.toLocaleDateString('en-US', { timeZone: timezone });
  const time = now.toLocaleTimeString('en-US', { timeZone: timezone, hour: '2-digit', minute: '2-digit' });
  return { date, time };
}

export async function getGuildCounterValues(
  guild: import('discord.js').Guild,
  timezone: string,
): Promise<CounterValues> {
  await guild.members.fetch().catch(() => {});
  const members = guild.memberCount;
  const bots = guild.members.cache.filter((m) => m.user.bot).size;
  const online = guild.members.cache.filter((m) => m.presence?.status && m.presence.status !== 'offline').size;
  const { date, time } = formatDateTime(timezone);
  return {
    members,
    bots,
    humans: Math.max(0, members - bots),
    online,
    boosts: guild.premiumSubscriptionCount ?? 0,
    date,
    time,
  };
}
