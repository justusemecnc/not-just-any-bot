import { EmbedBuilder } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { pickRandom } from '../../utils/helpers.js';

const jokes = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'A SQL query walks into a bar, walks up to two tables and asks... "Can I join you?"',
  'Why did the Discord bot break up? Too many attachment issues.',
  'I told my bot to be funny. It replied "Error: humor module not found."',
];

const roasts = [
  'Your code has fewer comments than a mime convention.',
  'Even my error handler has better social skills.',
  'You debug with console.log like it\'s a personality trait.',
];

const compliments = [
  'Your commit messages are actually readable. Legend.',
  'You use TypeScript. The bot respects you.',
  'Your server would be chaos without you. Probably.',
];

const eightBall = [
  'Yes.', 'No.', 'Maybe.', 'Ask again later.', 'Definitely not.', 'Absolutely.', 'Signs point to yes.', 'My lawyer says no comment.',
];

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

export const funModule: ModuleDefinition = {
  name: 'fun',
  description: 'Fun commands',

  slashCommands: [
    {
      name: 'joke',
      description: 'Get a random joke',
      module: 'fun',
      execute: async (ctx, interaction) => {
        await interaction.reply({ embeds: [embed(ctx, 'Joke', pickRandom(jokes, 1)[0]!)] });
      },
    },
    {
      name: '8ball',
      description: 'Ask the magic 8-ball',
      module: 'fun',
      options: [{ name: 'question', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const q = interaction.options.getString('question', true);
        await interaction.reply({ embeds: [embed(ctx, '🎱 8-Ball', `**Q:** ${q}\n**A:** ${pickRandom(eightBall, 1)[0]}`)] });
      },
    },
    {
      name: 'choose',
      description: 'Pick between options',
      module: 'fun',
      options: [{ name: 'options', description: 'comma separated', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const opts = interaction.options.getString('options', true).split(',').map((s) => s.trim()).filter(Boolean);
        if (opts.length < 2) { await interaction.reply({ content: 'Need at least 2 options.', ephemeral: true }); return; }
        await interaction.reply({ embeds: [embed(ctx, 'I choose', pickRandom(opts, 1)[0]!)] });
      },
    },
    {
      name: 'roast',
      description: 'Roast someone',
      module: 'fun',
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        await interaction.reply({ embeds: [embed(ctx, 'Roast', `${user}: ${pickRandom(roasts, 1)[0]}`, 'warning')] });
      },
    },
    {
      name: 'compliment',
      description: 'Compliment someone',
      module: 'fun',
      options: [{ name: 'user', type: 6, required: false }],
      execute: async (ctx, interaction) => {
        const user = interaction.options.getUser('user') ?? interaction.user;
        await interaction.reply({ embeds: [embed(ctx, 'Compliment', `${user}: ${pickRandom(compliments, 1)[0]}`, 'success')] });
      },
    },
    {
      name: 'rate',
      description: 'Rate something 0-100',
      module: 'fun',
      options: [{ name: 'thing', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const thing = interaction.options.getString('thing', true);
        const rating = Math.floor(Math.random() * 101);
        await interaction.reply({ embeds: [embed(ctx, 'Rating', `I rate **${thing}** a **${rating}/100**`)] });
      },
    },
    {
      name: 'ship',
      description: 'Ship two users',
      module: 'fun',
      options: [
        { name: 'user1', type: 6, required: true },
        { name: 'user2', type: 6, required: true },
      ],
      execute: async (ctx, interaction) => {
        const u1 = interaction.options.getUser('user1', true);
        const u2 = interaction.options.getUser('user2', true);
        const pct = Math.floor(Math.random() * 101);
        const shipName = u1.username.slice(0, Math.ceil(u1.username.length / 2)) + u2.username.slice(Math.floor(u2.username.length / 2));
        await interaction.reply({ embeds: [embed(ctx, '💕 Ship', `**${shipName}** — ${pct}% compatibility`)] });
      },
    },
    {
      name: 'reverse',
      description: 'Reverse text',
      module: 'fun',
      options: [{ name: 'text', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const text = interaction.options.getString('text', true);
        await interaction.reply({ content: text.split('').reverse().join('') });
      },
    },
    {
      name: 'mock',
      description: 'MoCk TeXt',
      module: 'fun',
      options: [{ name: 'text', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const text = interaction.options.getString('text', true);
        const mocked = text.split('').map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('');
        await interaction.reply({ content: mocked });
      },
    },
    {
      name: 'random',
      description: 'Random number',
      module: 'fun',
      options: [
        { name: 'min', type: 4, required: false },
        { name: 'max', type: 4, required: false },
      ],
      execute: async (ctx, interaction) => {
        const min = interaction.options.getInteger('min') ?? 1;
        const max = interaction.options.getInteger('max') ?? 100;
        const num = Math.floor(Math.random() * (max - min + 1)) + min;
        await interaction.reply({ content: `🎲 ${num} (${min}-${max})` });
      },
    },
  ],
};
