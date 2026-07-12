import {
  EmbedBuilder,
  type ChatInputCommandInteraction,
} from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { t } from '../../i18n/index.js';
import { formatUptime } from '../../utils/helpers.js';
import { TaskScheduler } from '../../core/scheduler.js';

const scheduler = new TaskScheduler();
const stats = { commandsRun: 0, errors: 0, startTime: Date.now() };

function embed(ctx: BotContext, desc: string, colorKey = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setDescription(desc).setColor(ctx.colors[colorKey] ?? ctx.colors.primary!);
}

export const adminModule: ModuleDefinition = {
  name: 'admin',
  description: 'Administration and bot management',

  slashCommands: [
    {
      name: 'ping',
      description: 'Check bot latency',
      module: 'admin',
      execute: async (ctx, interaction) => {
        const ms = Math.round(ctx.client.ws.ping);
        stats.commandsRun++;
        await interaction.reply(t(ctx.config.language, 'ping.response', { ms }));
      },
    },
    {
      name: 'uptime',
      description: 'Show bot uptime',
      module: 'admin',
      execute: async (ctx, interaction) => {
        const uptime = formatUptime(Date.now() - ctx.startedAt);
        await interaction.reply(t(ctx.config.language, 'uptime.response', { uptime }));
      },
    },
    {
      name: 'stats',
      description: 'Bot statistics',
      module: 'admin',
      permission: 'admin.stats',
      execute: async (ctx, interaction) => {
        const mem = process.memoryUsage();
        const e = embed(ctx, [
          `**Guilds:** ${ctx.client.guilds.cache.size}`,
          `**Users:** ${ctx.client.users.cache.size}`,
          `**Commands run:** ${stats.commandsRun}`,
          `**Errors:** ${stats.errors}`,
          `**Memory:** ${Math.round(mem.heapUsed / 1024 / 1024)}MB`,
          `**Uptime:** ${formatUptime(Date.now() - ctx.startedAt)}`,
        ].join('\n'));
        await interaction.reply({ embeds: [e] });
      },
    },
    {
      name: 'status',
      description: 'Live bot status',
      module: 'admin',
      execute: async (ctx, interaction) => {
        const e = embed(ctx, [
          `**Status:** ${ctx.config.status}`,
          `**Activity:** ${ctx.config.activity.type} ${ctx.config.activity.text}`,
          `**Language:** ${ctx.config.language}`,
          `**Timezone:** ${ctx.config.timezone}`,
          `**Maintenance:** ${ctx.config.maintenance ? 'Yes' : 'No'}`,
        ].join('\n'));
        await interaction.reply({ embeds: [e] });
      },
    },
    {
      name: 'maintenance',
      description: 'Toggle maintenance mode',
      module: 'admin',
      ownerOnly: true,
      options: [
        { name: 'enabled', description: 'Enable maintenance', type: 5, required: true },
      ],
      execute: async (ctx, interaction) => {
        const enabled = interaction.options.getBoolean('enabled', true);
        ctx.config.maintenance = enabled;
        await interaction.reply({
          embeds: [embed(ctx, `Maintenance mode: **${enabled ? 'ON' : 'OFF'}**`, enabled ? 'warning' : 'success')],
        });
      },
    },
    {
      name: 'blacklist',
      description: 'Manage user blacklist',
      module: 'admin',
      permission: 'admin.blacklist',
      options: [
        { name: 'action', description: 'add or remove', type: 3, required: true, choices: [
          { name: 'add', value: 'add' }, { name: 'remove', value: 'remove' }, { name: 'list', value: 'list' },
        ]},
        { name: 'user', description: 'User to blacklist', type: 6, required: false },
      ],
      execute: async (ctx, interaction) => {
        const action = interaction.options.getString('action', true);
        const user = interaction.options.getUser('user');
        const list = ctx.config.permissions.userBlacklist;

        if (action === 'list') {
          await interaction.reply({ embeds: [embed(ctx, list.length ? list.join('\n') : 'Nobody. Yet.')] });
          return;
        }
        if (!user) { await interaction.reply({ content: 'Need a user.', ephemeral: true }); return; }

        if (action === 'add' && !list.includes(user.id)) list.push(user.id);
        if (action === 'remove') {
          const idx = list.indexOf(user.id);
          if (idx >= 0) list.splice(idx, 1);
        }
        await interaction.reply({ embeds: [embed(ctx, `${action}ed ${user.tag}`, 'success')] });
      },
    },
    {
      name: 'performance',
      description: 'Performance monitor',
      module: 'admin',
      permission: 'admin.stats',
      execute: async (ctx, interaction) => {
        const mem = process.memoryUsage();
        const cpu = process.cpuUsage();
        const tasks = scheduler.getStats();
        const e = embed(ctx, [
          `**Heap:** ${Math.round(mem.heapUsed / 1024 / 1024)}MB / ${Math.round(mem.heapTotal / 1024 / 1024)}MB`,
          `**RSS:** ${Math.round(mem.rss / 1024 / 1024)}MB`,
          `**CPU user:** ${cpu.user}`,
          `**CPU system:** ${cpu.system}`,
          `**WS ping:** ${ctx.client.ws.ping}ms`,
          `**Scheduled tasks:** ${tasks.length}`,
        ].join('\n'));
        await interaction.reply({ embeds: [e] });
      },
    },
  ],

  onLoad: async (ctx) => {
    scheduler.schedule(`${ctx.config.id}:stats`, () => {
      // Nothing exciting. Just keeping the scheduler honest.
    }, 60_000);
  },

  onUnload: async () => {
    scheduler.cancelAll();
  },
};

export { stats };
