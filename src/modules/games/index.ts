import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { pickRandom } from '../../utils/helpers.js';

const activeGames = new Map<string, { type: string; data: Record<string, unknown> }>();

function embed(ctx: BotContext, title: string, desc: string): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors.primary!);
}

export const gamesModule: ModuleDefinition = {
  name: 'games',
  description: 'Mini games',

  slashCommands: [
    {
      name: 'rps',
      description: 'Rock Paper Scissors',
      module: 'games',
      options: [
        { name: 'choice', type: 3, required: true, choices: [
          { name: 'rock', value: 'rock' }, { name: 'paper', value: 'paper' }, { name: 'scissors', value: 'scissors' },
        ]},
      ],
      execute: async (ctx, interaction) => {
        const choices = ['rock', 'paper', 'scissors'];
        const player = interaction.options.getString('choice', true);
        const bot = pickRandom(choices, 1)[0]!;
        const wins: Record<string, string> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
        let result = 'Draw!';
        if (wins[player] === bot) result = 'You win!';
        else if (player !== bot) result = 'You lose!';
        await interaction.reply({
          embeds: [embed(ctx, 'Rock Paper Scissors', `You: ${player}\nBot: ${bot}\n**${result}**`)],
        });
      },
    },
    {
      name: 'tictactoe',
      description: 'Play Tic Tac Toe',
      module: 'games',
      options: [{ name: 'opponent', type: 6, required: true }],
      execute: async (ctx, interaction) => {
        const opponent = interaction.options.getUser('opponent', true);
        const board = Array(9).fill('⬜');
        activeGames.set(interaction.channelId!, { type: 'ttt', data: { board, turn: interaction.user.id, players: [interaction.user.id, opponent.id] } });
        await interaction.reply({
          embeds: [embed(ctx, 'Tic Tac Toe', `${interaction.user} vs ${opponent}\n${board.join('')}`)],
        });
      },
    },
    {
      name: 'guess',
      description: 'Guess the number (1-100)',
      module: 'games',
      execute: async (ctx, interaction) => {
        const num = Math.floor(Math.random() * 100) + 1;
        activeGames.set(`${interaction.user.id}:guess`, { type: 'guess', data: { num, attempts: 0 } });
        await interaction.reply({ embeds: [embed(ctx, 'Guess the Number', "I'm thinking of a number 1-100. Use `/guessnum` to guess!")] });
      },
    },
    {
      name: 'guessnum',
      description: 'Submit a guess',
      module: 'games',
      options: [{ name: 'number', type: 4, required: true, min_value: 1, max_value: 100 }],
      execute: async (ctx, interaction) => {
        const game = activeGames.get(`${interaction.user.id}:guess`);
        if (!game) { await interaction.reply({ content: 'Start a game with /guess first.', ephemeral: true }); return; }
        const guess = interaction.options.getInteger('number', true);
        const target = game.data.num as number;
        (game.data.attempts as number)++;
        if (guess === target) {
          activeGames.delete(`${interaction.user.id}:guess`);
          await interaction.reply({ embeds: [embed(ctx, 'Correct!', `Got it in ${game.data.attempts} attempts!`)] });
        } else {
          await interaction.reply({
            embeds: [embed(ctx, 'Nope', guess < target ? 'Higher!' : 'Lower!')],
            ephemeral: true,
          });
        }
      },
    },
    {
      name: 'trivia',
      description: 'Answer a trivia question',
      module: 'games',
      execute: async (ctx, interaction) => {
        const questions = [
          { q: 'What language is this bot written in?', a: ['typescript', 'ts'] },
          { q: 'How many sides does a hexagon have?', a: ['6', 'six'] },
          { q: 'What does HTTP stand for?', a: ['hypertext transfer protocol'] },
        ];
        const q = pickRandom(questions, 1)[0]!;
        activeGames.set(`${interaction.user.id}:trivia`, { type: 'trivia', data: { answer: q.a } });
        await interaction.reply({ embeds: [embed(ctx, 'Trivia', q.q)] });
      },
    },
    {
      name: 'triviaanswer',
      description: 'Answer the trivia question',
      module: 'games',
      options: [{ name: 'answer', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const game = activeGames.get(`${interaction.user.id}:trivia`);
        if (!game) { await interaction.reply({ content: 'No active trivia. Use /trivia first.', ephemeral: true }); return; }
        const answer = interaction.options.getString('answer', true).toLowerCase();
        const correct = (game.data.answer as string[]).some((a) => answer.includes(a));
        activeGames.delete(`${interaction.user.id}:trivia`);
        await interaction.reply({ embeds: [embed(ctx, correct ? 'Correct!' : 'Wrong!', correct ? 'You got it!' : 'Better luck next time.')] });
      },
    },
    {
      name: 'hangman',
      description: 'Play hangman',
      module: 'games',
      execute: async (ctx, interaction) => {
        const words = ['discord', 'typescript', 'moderation', 'giveaway', 'reaction'];
        const word = pickRandom(words, 1)[0]!;
        activeGames.set(`${interaction.user.id}:hangman`, {
          type: 'hangman', data: { word, guessed: [], lives: 6, display: '_'.repeat(word.length) },
        });
        await interaction.reply({ embeds: [embed(ctx, 'Hangman', `Word: ${'_'.repeat(word.length)}\nLives: 6\nUse /hangmanguess to play.`)] });
      },
    },
    {
      name: 'hangmanguess',
      description: 'Guess a letter in hangman',
      module: 'games',
      options: [{ name: 'letter', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const game = activeGames.get(`${interaction.user.id}:hangman`);
        if (!game) { await interaction.reply({ content: 'No active hangman game.', ephemeral: true }); return; }
        const letter = interaction.options.getString('letter', true).toLowerCase()[0]!;
        const guessed = game.data.guessed as string[];
        const word = game.data.word as string;
        if (guessed.includes(letter)) { await interaction.reply({ content: 'Already guessed.', ephemeral: true }); return; }
        guessed.push(letter);
        if (!word.includes(letter)) (game.data.lives as number)--;
        const display = word.split('').map((c) => (guessed.includes(c) ? c : '_')).join('');
        if (display === word) {
          activeGames.delete(`${interaction.user.id}:hangman`);
          await interaction.reply({ embeds: [embed(ctx, 'You won!', `The word was **${word}**`)] });
        } else if ((game.data.lives as number) <= 0) {
          activeGames.delete(`${interaction.user.id}:hangman`);
          await interaction.reply({ embeds: [embed(ctx, 'Game Over', `The word was **${word}**`)] });
        } else {
          await interaction.reply({ embeds: [embed(ctx, 'Hangman', `Word: ${display}\nLives: ${game.data.lives}`)] });
        }
      },
    },
    {
      name: 'dice',
      description: 'Roll dice',
      module: 'games',
      options: [{ name: 'sides', type: 4, required: false, min_value: 2, max_value: 100 }],
      execute: async (ctx, interaction) => {
        const sides = interaction.options.getInteger('sides') ?? 6;
        const roll = Math.floor(Math.random() * sides) + 1;
        await interaction.reply({ embeds: [embed(ctx, 'Dice Roll', `🎲 You rolled **${roll}** (d${sides})`)] });
      },
    },
    {
      name: 'higherlower',
      description: 'Higher or lower card game',
      module: 'games',
      execute: async (ctx, interaction) => {
        const current = Math.floor(Math.random() * 13) + 1;
        activeGames.set(`${interaction.user.id}:hl`, { type: 'hl', data: { current, score: 0 } });
        await interaction.reply({ embeds: [embed(ctx, 'Higher or Lower', `Current card: **${current}**\nUse /hlguess to play.`)] });
      },
    },
    {
      name: 'hlguess',
      description: 'Guess higher or lower',
      module: 'games',
      options: [{ name: 'guess', type: 3, required: true, choices: [
        { name: 'higher', value: 'higher' }, { name: 'lower', value: 'lower' },
      ]}],
      execute: async (ctx, interaction) => {
        const game = activeGames.get(`${interaction.user.id}:hl`);
        if (!game) { await interaction.reply({ content: 'Start with /higherlower first.', ephemeral: true }); return; }
        const guess = interaction.options.getString('guess', true);
        const current = game.data.current as number;
        const next = Math.floor(Math.random() * 13) + 1;
        const correct = (guess === 'higher' && next > current) || (guess === 'lower' && next < current) || next === current;
        if (correct) {
          (game.data.score as number)++;
          game.data.current = next;
          await interaction.reply({ embeds: [embed(ctx, 'Correct!', `Next: **${next}** | Score: ${game.data.score}`)] });
        } else {
          const score = game.data.score;
          activeGames.delete(`${interaction.user.id}:hl`);
          await interaction.reply({ embeds: [embed(ctx, 'Game Over', `Card was **${next}**. Final score: **${score}**`)] });
        }
      },
    },
  ],
};
