import { ActivityType, type Client } from 'discord.js';
import type { BotConfig } from './configValidator.js';

const activityMap: Record<string, ActivityType> = {
  Playing: ActivityType.Playing,
  Streaming: ActivityType.Streaming,
  Listening: ActivityType.Listening,
  Watching: ActivityType.Watching,
  Competing: ActivityType.Competing,
};

const statusMap = {
  online: 'online',
  idle: 'idle',
  dnd: 'dnd',
  invisible: 'invisible',
} as const;

export function resolveActivityText(client: Client, template: string): string {
  const guilds = client.guilds.cache;
  const guildCount = guilds.size;
  const memberCount = guilds.reduce((sum, g) => sum + g.memberCount, 0);
  const guildName = guildCount === 1 ? (guilds.first()?.name ?? 'a server') : `${guildCount} servers`;

  return template
    .replace(/\{members\}/gi, String(memberCount))
    .replace(/\{guilds\}/gi, String(guildCount))
    .replace(/\{users\}/gi, String(client.users.cache.size))
    .replace(/\{guildName\}/gi, guildName)
    .replace(/\{ping\}/gi, String(Math.round(client.ws.ping)));
}

export function applyPresence(client: Client, config: BotConfig): void {
  const { activity, status } = config;
  const text = resolveActivityText(client, activity.text);

  const presence = {
    status: statusMap[status],
    activities: text
      ? [{
          name: text.slice(0, 128),
          type: activityMap[activity.type] ?? ActivityType.Playing,
          url: activity.type === 'Streaming' ? activity.url : undefined,
        }]
      : [],
  };

  client.user?.setPresence(presence);
}

export function hasDynamicActivity(text: string): boolean {
  return /\{(members|guilds|users|guildName|ping)\}/i.test(text);
}
