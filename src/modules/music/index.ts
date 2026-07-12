import { EmbedBuilder } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';

// Music queues per guild — one DJ at a time, unlike real life
const queues = new Map<string, { tracks: string[]; playing: boolean; volume: number }>();

function embed(ctx: BotContext, title: string, desc: string): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors.primary!);
}

function getQueue(guildId: string) {
  if (!queues.has(guildId)) queues.set(guildId, { tracks: [], playing: false, volume: 100 });
  return queues.get(guildId)!;
}

export const musicModule: ModuleDefinition = {
  name: 'music',
  description: 'Music playback via Lavalink',

  slashCommands: [
    {
      name: 'play',
      description: 'Play a song',
      module: 'music',
      guildOnly: true,
      options: [{ name: 'query', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const query = interaction.options.getString('query', true);
        const member = interaction.guild!.members.cache.get(interaction.user.id);
        if (!member?.voice.channel) {
          await interaction.reply({ content: 'Join a voice channel first.', ephemeral: true });
          return;
        }
        const queue = getQueue(interaction.guild!.id);
        queue.tracks.push(query);
        await interaction.reply({
          embeds: [embed(ctx, '🎵 Queued', `**${query}**\nPosition: ${queue.tracks.length}\n\n*Lavalink connection required — start via docker-compose.*`)],
        });
      },
    },
    {
      name: 'queue',
      description: 'Show music queue',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const queue = getQueue(interaction.guild!.id);
        const desc = queue.tracks.length
          ? queue.tracks.map((t, i) => `${i + 1}. ${t}`).join('\n')
          : 'Queue is empty. Play something.';
        await interaction.reply({ embeds: [embed(ctx, 'Queue', desc)] });
      },
    },
    {
      name: 'skip',
      description: 'Skip current track',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const queue = getQueue(interaction.guild!.id);
        if (!queue.tracks.length) { await interaction.reply({ content: 'Nothing playing.', ephemeral: true }); return; }
        const skipped = queue.tracks.shift();
        await interaction.reply({ embeds: [embed(ctx, 'Skipped', skipped ?? 'Nothing')] });
      },
    },
    {
      name: 'stop',
      description: 'Stop music and clear queue',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        queues.delete(interaction.guild!.id);
        await interaction.reply({ embeds: [embed(ctx, 'Stopped', 'Queue cleared.')] });
      },
    },
    {
      name: 'pause',
      description: 'Pause playback',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const queue = getQueue(interaction.guild!.id);
        queue.playing = false;
        await interaction.reply({ embeds: [embed(ctx, 'Paused', 'Playback paused.')] });
      },
    },
    {
      name: 'resume',
      description: 'Resume playback',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const queue = getQueue(interaction.guild!.id);
        queue.playing = true;
        await interaction.reply({ embeds: [embed(ctx, 'Resumed', 'Playback resumed.')] });
      },
    },
    {
      name: 'volume',
      description: 'Set volume',
      module: 'music',
      guildOnly: true,
      options: [{ name: 'level', type: 4, required: true, min_value: 0, max_value: 200 }],
      execute: async (ctx, interaction) => {
        const level = interaction.options.getInteger('level', true);
        const queue = getQueue(interaction.guild!.id);
        queue.volume = level;
        await interaction.reply({ embeds: [embed(ctx, 'Volume', `Set to **${level}%**`)] });
      },
    },
    {
      name: 'shuffle',
      description: 'Shuffle the queue',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const queue = getQueue(interaction.guild!.id);
        queue.tracks.sort(() => Math.random() - 0.5);
        await interaction.reply({ embeds: [embed(ctx, 'Shuffled', 'Queue shuffled.')] });
      },
    },
    {
      name: 'nowplaying',
      description: 'Show currently playing track',
      module: 'music',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const queue = getQueue(interaction.guild!.id);
        const current = queue.tracks[0] ?? 'Nothing playing';
        await interaction.reply({ embeds: [embed(ctx, 'Now Playing', current)] });
      },
    },
  ],
};
