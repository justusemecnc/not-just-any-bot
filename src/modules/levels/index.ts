import { EmbedBuilder } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { xpForLevel, levelFromXp } from '../../utils/helpers.js';

const voiceXpTracker = new Map<string, number>();

async function fetchRankCard(url: string, data: Record<string, string | number>): Promise<Buffer | null> {
  try {
    const res = await fetch(`${url}/rankcard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function getLevel(guildId: string, userId: string) {
  return getDb().prepare(`SELECT * FROM levels WHERE guild_id = ? AND user_id = ?`).get(guildId, userId) as {
    xp: number; level: number; prestige: number;
  } | undefined;
}

function addXp(guildId: string, userId: string, amount: number): { xp: number; level: number; leveledUp: boolean } {
  const row = getLevel(guildId, userId) ?? { xp: 0, level: 0, prestige: 0 };
  const newXp = row.xp + amount;
  const newLevel = levelFromXp(newXp);
  const leveledUp = newLevel > row.level;
  getDb().prepare(
    `INSERT INTO levels (guild_id, user_id, xp, level, prestige) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET xp = ?, level = ?`,
  ).run(guildId, userId, newXp, newLevel, row.prestige, newXp, newLevel);
  return { xp: newXp, level: newLevel, leveledUp };
}

export const levelsModule: ModuleDefinition = {
  name: 'levels',
  description: 'XP and leveling system',

  slashCommands: [
    {
      name: 'rank',
      description: 'View your rank card',
      module: 'levels',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        const row = getLevel(interaction.guild!.id, user.id) ?? { xp: 0, level: 0, prestige: 0 };
        const nextXp = xpForLevel(row.level + 1);

        if (ctx.config.python.enabled) {
          const img = await fetchRankCard(ctx.config.python.url, {
            username: user.username,
            avatar: user.displayAvatarURL({ extension: 'png', size: 128 }),
            level: row.level,
            xp: row.xp,
            nextXp,
            prestige: row.prestige,
          });
          if (img) {
            await interaction.reply({ files: [{ attachment: img, name: 'rank.png' }] });
            return;
          }
        }

        await interaction.reply({
          embeds: [new EmbedBuilder()
            .setTitle(`${user.username} — Level ${row.level}`)
            .setDescription(`**XP:** ${row.xp}/${nextXp}\n**Prestige:** ${row.prestige}`)
            .setColor(ctx.colors.primary!)
            .setThumbnail(user.displayAvatarURL())],
        });
      },
    },
    {
      name: 'leaderboard',
      description: 'Server XP leaderboard',
      module: 'levels',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const rows = getDb().prepare(
          `SELECT user_id, xp, level FROM levels WHERE guild_id = ? ORDER BY xp DESC LIMIT 10`,
        ).all(interaction.guild!.id) as { user_id: string; xp: number; level: number }[];
        const desc = rows.length
          ? rows.map((r, i) => `${i + 1}. <@${r.user_id}> — Lv.${r.level} (${r.xp} XP)`).join('\n')
          : 'Nobody has XP yet. Chat more.';
        await interaction.reply({
          embeds: [new EmbedBuilder().setTitle('Leaderboard').setDescription(desc).setColor(ctx.colors.primary!)],
        });
      },
    },
    {
      name: 'prestige',
      description: 'Prestige your level',
      module: 'levels',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const row = getLevel(interaction.guild!.id, interaction.user.id);
        if (!row || row.level < 50) {
          await interaction.reply({ content: 'Need level 50 to prestige.', ephemeral: true });
          return;
        }
        getDb().prepare(
          `UPDATE levels SET xp = 0, level = 0, prestige = prestige + 1 WHERE guild_id = ? AND user_id = ?`,
        ).run(interaction.guild!.id, interaction.user.id);
        await interaction.reply({
          embeds: [new EmbedBuilder().setDescription(`Prestiged! Now prestige ${row.prestige + 1}.`).setColor(ctx.colors.success!)],
        });
      },
    },
  ],

  registerEvents: (ctx) => {
    const xpCooldown = new Map<string, number>();

    ctx.client.on('messageCreate', async (message) => {
      if (message.author.bot || !message.guild) return;
      const key = `${message.guild.id}:${message.author.id}`;
      if ((xpCooldown.get(key) ?? 0) > Date.now()) return;
      xpCooldown.set(key, Date.now() + 60_000);

      const result = addXp(message.guild.id, message.author.id, Math.floor(Math.random() * 15) + 5);
      if (result.leveledUp) {
        await message.channel.send(`🎉 ${message.author} reached **Level ${result.level}**!`);
      }
    });

    ctx.client.on('voiceStateUpdate', async (oldState, newState) => {
      if (!newState.member || newState.member.user.bot) return;
      const key = `${newState.guild.id}:${newState.member.id}`;

      if (newState.channel && !oldState.channel) {
        voiceXpTracker.set(key, Date.now());
      } else if (!newState.channel && oldState.channel) {
        const start = voiceXpTracker.get(key);
        if (start) {
          const minutes = Math.floor((Date.now() - start) / 60_000);
          if (minutes > 0) addXp(newState.guild.id, newState.member.id, minutes * 5);
          voiceXpTracker.delete(key);
        }
      }
    });
  },
};
