import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { pickRandom } from '../../utils/helpers.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

async function endGiveaway(ctx: BotContext, giveawayId: number): Promise<void> {
  const row = getDb().prepare(`SELECT * FROM giveaways WHERE id = ?`).get(giveawayId) as {
    id: number; channel_id: string; message_id: string; prize: string; winners_count: number; ended: number;
  } | undefined;
  if (!row || row.ended) return;

  const entries = getDb().prepare(`SELECT user_id, bonus FROM giveaway_entries WHERE giveaway_id = ?`).all(giveawayId) as {
    user_id: string; bonus: number;
  }[];

  const pool: string[] = [];
  for (const e of entries) {
    for (let i = 0; i <= e.bonus; i++) pool.push(e.user_id);
  }

  const winners = pickRandom(pool, row.winners_count);
  getDb().prepare(`UPDATE giveaways SET ended = 1 WHERE id = ?`).run(giveawayId);

  const channel = await ctx.client.channels.fetch(row.channel_id).catch(() => null);
  if (channel?.isTextBased() && 'send' in channel) {
    const winnerText = winners.length ? winners.map((w) => `<@${w}>`).join(', ') : 'No entries. Sad.';
    await channel.send({
      embeds: [embed(ctx, '🎉 Giveaway Ended', `**Prize:** ${row.prize}\n**Winners:** ${winnerText}`, 'success')],
    });
  }
}

export const giveawaysModule: ModuleDefinition = {
  name: 'giveaways',
  description: 'Timed giveaway system',

  slashCommands: [
    {
      name: 'giveaway',
      description: 'Start a giveaway',
      module: 'giveaways',
      permission: 'admin.giveaway',
      guildOnly: true,
      options: [
        { name: 'prize', type: 3, required: true },
        { name: 'duration', description: 'e.g. 1h, 1d', type: 3, required: true },
        { name: 'winners', type: 4, required: false, min_value: 1, max_value: 20 },
      ],
      execute: async (ctx, interaction) => {
        const prize = interaction.options.getString('prize', true);
        const duration = interaction.options.getString('duration', true);
        const winners = interaction.options.getInteger('winners') ?? 1;
        const match = duration.match(/^(\d+)(m|h|d)$/);
        if (!match) { await interaction.reply({ content: 'Use 10m, 1h, 1d', ephemeral: true }); return; }
        const multipliers: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 };
        const endsAt = new Date(Date.now() + parseInt(match[1]!) * multipliers[match[2]!]!).toISOString();

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel('🎉 Enter').setStyle(ButtonStyle.Primary).setCustomId('gw_enter'),
        );

        const msg = await interaction.reply({
          embeds: [embed(ctx, '🎉 Giveaway', `**Prize:** ${prize}\n**Winners:** ${winners}\n**Ends:** <t:${Math.floor(new Date(endsAt).getTime() / 1000)}:R>`)],
          components: [row],
          fetchReply: true,
        });

        const result = getDb().prepare(
          `INSERT INTO giveaways (guild_id, channel_id, message_id, prize, winners_count, ends_at) VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(interaction.guild!.id, interaction.channelId, msg.id, prize, winners, endsAt);

        const giveawayId = result.lastInsertRowid as number;
        const delay = new Date(endsAt).getTime() - Date.now();
        setTimeout(() => endGiveaway(ctx, giveawayId), delay);
      },
    },
    {
      name: 'reroll',
      description: 'Reroll giveaway winners',
      module: 'giveaways',
      permission: 'admin.giveaway',
      guildOnly: true,
      options: [{ name: 'message_id', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const messageId = interaction.options.getString('message_id', true);
        const row = getDb().prepare(`SELECT id FROM giveaways WHERE message_id = ?`).get(messageId) as { id: number } | undefined;
        if (!row) { await interaction.reply({ content: 'Giveaway not found.', ephemeral: true }); return; }
        getDb().prepare(`UPDATE giveaways SET ended = 0 WHERE id = ?`).run(row.id);
        await endGiveaway(ctx, row.id);
        await interaction.reply({ embeds: [embed(ctx, 'Rerolled', 'New winners picked.', 'success')] });
      },
    },
    {
      name: 'gend',
      description: 'End giveaway early',
      module: 'giveaways',
      permission: 'admin.giveaway',
      guildOnly: true,
      options: [{ name: 'message_id', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const messageId = interaction.options.getString('message_id', true);
        const row = getDb().prepare(`SELECT id FROM giveaways WHERE message_id = ?`).get(messageId) as { id: number } | undefined;
        if (!row) { await interaction.reply({ content: 'Giveaway not found.', ephemeral: true }); return; }
        await endGiveaway(ctx, row.id);
        await interaction.reply({ embeds: [embed(ctx, 'Ended', 'Giveaway ended early.', 'warning')] });
      },
    },
  ],

  registerEvents: (ctx) => {
    ctx.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isButton() || interaction.customId !== 'gw_enter') return;
      const row = getDb().prepare(`SELECT id, ended FROM giveaways WHERE message_id = ?`).get(interaction.message.id) as { id: number; ended: number } | undefined;
      if (!row || row.ended) {
        await interaction.reply({ content: 'This giveaway is over.', ephemeral: true });
        return;
      }
      getDb().prepare(`INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)`).run(row.id, interaction.user.id);
      await interaction.reply({ content: "You're in! Good luck.", ephemeral: true });
    });

    // Resume pending giveaways on startup
    setTimeout(() => {
      const pending = getDb().prepare(`SELECT id, ends_at FROM giveaways WHERE ended = 0`).all() as { id: number; ends_at: string }[];
      for (const g of pending) {
        const delay = Math.max(0, new Date(g.ends_at).getTime() - Date.now());
        setTimeout(() => endGiveaway(ctx, g.id), delay);
      }
    }, 5000);
  },
};
