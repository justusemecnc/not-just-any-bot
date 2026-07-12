import { EmbedBuilder } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { getDb } from '../../database/client.js';
import { pickRandom } from '../../utils/helpers.js';

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

function getEconomy(guildId: string, userId: string) {
  return getDb().prepare(`SELECT * FROM economy WHERE guild_id = ? AND user_id = ?`).get(guildId, userId) as {
    wallet: number; bank: number; last_daily: string | null; last_weekly: string | null; last_monthly: string | null;
  } | undefined;
}

function ensureEconomy(guildId: string, userId: string) {
  const row = getEconomy(guildId, userId);
  if (!row) {
    getDb().prepare(`INSERT INTO economy (guild_id, user_id, wallet, bank) VALUES (?, ?, 100, 0)`).run(guildId, userId);
    return { wallet: 100, bank: 0, last_daily: null, last_weekly: null, last_monthly: null };
  }
  return row;
}

function _cooldownCheck(last: string | null, hours: number): boolean {
  if (!last) return true;
  return Date.now() - new Date(last).getTime() > hours * 3_600_000;
}

export const economyModule: ModuleDefinition = {
  name: 'economy',
  description: 'Server economy system',

  slashCommands: [
    {
      name: 'balance',
      description: 'Check your balance',
      module: 'economy',
      guildOnly: true,
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        const row = ensureEconomy(interaction.guild!.id, user.id);
        await interaction.reply({
          embeds: [embed(ctx, `${user.username}'s Balance`, `💵 Wallet: **${row.wallet}**\n🏦 Bank: **${row.bank}**`)],
        });
      },
    },
    {
      name: 'daily',
      description: 'Claim daily reward',
      module: 'economy',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const row = ensureEconomy(interaction.guild!.id, interaction.user.id);
        if (!_cooldownCheck(row.last_daily, 24)) {
          await interaction.reply({ content: 'Already claimed daily.', ephemeral: true });
          return;
        }
        const amount = 500 + Math.floor(Math.random() * 200);
        getDb().prepare(`UPDATE economy SET wallet = wallet + ?, last_daily = ? WHERE guild_id = ? AND user_id = ?`).run(
          amount, new Date().toISOString(), interaction.guild!.id, interaction.user.id,
        );
        await interaction.reply({ embeds: [embed(ctx, 'Daily Reward', `+${amount} coins!`, 'success')] });
      },
    },
    {
      name: 'work',
      description: 'Work for coins',
      module: 'economy',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const jobs = ['fixed a bug', 'deployed on Friday', 'answered a Slack ping', 'pretended to work'];
        const amount = 50 + Math.floor(Math.random() * 150);
        getDb().prepare(`UPDATE economy SET wallet = wallet + ? WHERE guild_id = ? AND user_id = ?`).run(
          amount, interaction.guild!.id, interaction.user.id,
        );
        await interaction.reply({
          embeds: [embed(ctx, 'Work', `You ${pickRandom(jobs, 1)[0]} and earned **${amount}** coins.`, 'success')],
        });
      },
    },
    {
      name: 'crime',
      description: 'Commit a crime for coins',
      module: 'economy',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const success = Math.random() > 0.4;
        if (success) {
          const amount = 100 + Math.floor(Math.random() * 300);
          getDb().prepare(`UPDATE economy SET wallet = wallet + ? WHERE guild_id = ? AND user_id = ?`).run(
            amount, interaction.guild!.id, interaction.user.id,
          );
          await interaction.reply({ embeds: [embed(ctx, 'Crime', `Got away with **${amount}** coins!`, 'success')] });
        } else {
          const fine = 50 + Math.floor(Math.random() * 100);
          getDb().prepare(`UPDATE economy SET wallet = MAX(0, wallet - ?) WHERE guild_id = ? AND user_id = ?`).run(
            fine, interaction.guild!.id, interaction.user.id,
          );
          await interaction.reply({ embeds: [embed(ctx, 'Busted', `Caught! Fined **${fine}** coins.`, 'error')] });
        }
      },
    },
    {
      name: 'deposit',
      description: 'Deposit coins to bank',
      module: 'economy',
      guildOnly: true,
      options: [{ name: 'amount', type: 4, required: true, min_value: 1 }],
      execute: async (ctx, interaction) => {
        const amount = interaction.options.getInteger('amount', true);
        const row = ensureEconomy(interaction.guild!.id, interaction.user.id);
        if (row.wallet < amount) { await interaction.reply({ content: 'Not enough coins.', ephemeral: true }); return; }
        getDb().prepare(`UPDATE economy SET wallet = wallet - ?, bank = bank + ? WHERE guild_id = ? AND user_id = ?`).run(
          amount, amount, interaction.guild!.id, interaction.user.id,
        );
        await interaction.reply({ embeds: [embed(ctx, 'Deposited', `${amount} coins → bank`, 'success')] });
      },
    },
    {
      name: 'withdraw',
      description: 'Withdraw coins from bank',
      module: 'economy',
      guildOnly: true,
      options: [{ name: 'amount', type: 4, required: true, min_value: 1 }],
      execute: async (ctx, interaction) => {
        const amount = interaction.options.getInteger('amount', true);
        const row = ensureEconomy(interaction.guild!.id, interaction.user.id);
        if (row.bank < amount) { await interaction.reply({ content: 'Not enough in bank.', ephemeral: true }); return; }
        getDb().prepare(`UPDATE economy SET wallet = wallet + ?, bank = bank - ? WHERE guild_id = ? AND user_id = ?`).run(
          amount, amount, interaction.guild!.id, interaction.user.id,
        );
        await interaction.reply({ embeds: [embed(ctx, 'Withdrawn', `${amount} coins → wallet`, 'success')] });
      },
    },
    {
      name: 'transfer',
      description: 'Transfer coins to another user',
      module: 'economy',
      guildOnly: true,
      options: [
        { name: 'user', type: 6, required: true },
        { name: 'amount', type: 4, required: true, min_value: 1 },
      ],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user', true);
        const amount = interaction.options.getInteger('amount', true);
        const row = ensureEconomy(interaction.guild!.id, interaction.user.id);
        if (row.wallet < amount) { await interaction.reply({ content: 'Not enough coins.', ephemeral: true }); return; }
        ensureEconomy(interaction.guild!.id, user.id);
        getDb().prepare(`UPDATE economy SET wallet = wallet - ? WHERE guild_id = ? AND user_id = ?`).run(
          amount, interaction.guild!.id, interaction.user.id,
        );
        getDb().prepare(`UPDATE economy SET wallet = wallet + ? WHERE guild_id = ? AND user_id = ?`).run(
          amount, interaction.guild!.id, user.id,
        );
        await interaction.reply({ embeds: [embed(ctx, 'Transfer', `Sent **${amount}** coins to ${user.tag}`, 'success')] });
      },
    },
    {
      name: 'coinflip',
      description: 'Flip a coin',
      module: 'economy',
      guildOnly: true,
      options: [
        { name: 'side', type: 3, required: true, choices: [
          { name: 'heads', value: 'heads' }, { name: 'tails', value: 'tails' },
        ]},
        { name: 'bet', type: 4, required: true, min_value: 10 },
      ],
      execute: async (ctx, interaction) => {
        const side = interaction.options.getString('side', true);
        const bet = interaction.options.getInteger('bet', true);
        const row = ensureEconomy(interaction.guild!.id, interaction.user.id);
        if (row.wallet < bet) { await interaction.reply({ content: 'Not enough coins.', ephemeral: true }); return; }
        const result = Math.random() > 0.5 ? 'heads' : 'tails';
        if (result === side) {
          getDb().prepare(`UPDATE economy SET wallet = wallet + ? WHERE guild_id = ? AND user_id = ?`).run(
            bet, interaction.guild!.id, interaction.user.id,
          );
          await interaction.reply({ embeds: [embed(ctx, 'Coinflip', `${result}! Won **${bet}** coins.`, 'success')] });
        } else {
          getDb().prepare(`UPDATE economy SET wallet = wallet - ? WHERE guild_id = ? AND user_id = ?`).run(
            bet, interaction.guild!.id, interaction.user.id,
          );
          await interaction.reply({ embeds: [embed(ctx, 'Coinflip', `${result}! Lost **${bet}** coins.`, 'error')] });
        }
      },
    },
    {
      name: 'slots',
      description: 'Play slots',
      module: 'economy',
      guildOnly: true,
      options: [{ name: 'bet', type: 4, required: true, min_value: 10 }],
      execute: async (ctx, interaction) => {
        const bet = interaction.options.getInteger('bet', true);
        const row = ensureEconomy(interaction.guild!.id, interaction.user.id);
        if (row.wallet < bet) { await interaction.reply({ content: 'Not enough coins.', ephemeral: true }); return; }
        const symbols = ['🍒', '🍋', '💎', '7️⃣'];
        const reels = [pickRandom(symbols, 1)[0], pickRandom(symbols, 1)[0], pickRandom(symbols, 1)[0]];
        const win = reels[0] === reels[1] && reels[1] === reels[2];
        const payout = win ? bet * 5 : -bet;
        getDb().prepare(`UPDATE economy SET wallet = MAX(0, wallet + ?) WHERE guild_id = ? AND user_id = ?`).run(
          payout, interaction.guild!.id, interaction.user.id,
        );
        await interaction.reply({
          embeds: [embed(ctx, 'Slots', `${reels.join(' | ')}\n${win ? `Won **${bet * 5}**!` : `Lost **${bet}**.`}`, win ? 'success' : 'error')],
        });
      },
    },
    {
      name: 'ecoleaderboard',
      description: 'Economy leaderboard',
      module: 'economy',
      guildOnly: true,
      execute: async (ctx, interaction) => {
        const rows = getDb().prepare(
          `SELECT user_id, wallet + bank as total FROM economy WHERE guild_id = ? ORDER BY total DESC LIMIT 10`,
        ).all(interaction.guild!.id) as { user_id: string; total: number }[];
        const desc = rows.map((r, i) => `${i + 1}. <@${r.user_id}> — **${r.total}** coins`).join('\n') || 'Nobody has coins.';
        await interaction.reply({ embeds: [embed(ctx, 'Economy Leaderboard', desc)] });
      },
    },
  ],
};
