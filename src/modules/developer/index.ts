import { EmbedBuilder } from 'discord.js';
import type { ModuleDefinition, BotContext } from '../../commands/types.js';
import { reloadBotConfig } from '../../core/configLoader.js';
import { clearI18nCache } from '../../i18n/index.js';
import { getDb, backupDatabase } from '../../database/client.js';
import { Cache } from '../../utils/cache.js';
import { t } from '../../i18n/index.js';
import { formatUptime } from '../../utils/helpers.js';

const devCache = new Cache<unknown>(60_000);

function embed(ctx: BotContext, title: string, desc: string, color = 'primary'): EmbedBuilder {
  return new EmbedBuilder().setTitle(title).setDescription(desc).setColor(ctx.colors[color] ?? ctx.colors.primary!);
}

export const developerModule: ModuleDefinition = {
  name: 'developer',
  description: 'Developer and debug commands',

  slashCommands: [
    {
      name: 'reload',
      description: 'Reload bot components',
      module: 'developer',
      ownerOnly: true,
      options: [{
        name: 'target', type: 3, required: true, choices: [
          { name: 'config', value: 'config' },
          { name: 'modules', value: 'modules' },
          { name: 'commands', value: 'commands' },
          { name: 'language', value: 'language' },
        ],
      }],
      execute: async (ctx, interaction) => {
        const target = interaction.options.getString('target', true);
        if (target === 'config') {
          ctx.config = reloadBotConfig(ctx.config.id);
          await interaction.reply({ content: t(ctx.config.language, 'reload.config') });
        } else if (target === 'language') {
          clearI18nCache();
          await interaction.reply({ content: t(ctx.config.language, 'reload.config') });
        } else if (target === 'modules') {
          await ctx.reloadModules?.();
          await interaction.reply({ content: t(ctx.config.language, 'reload.modules') });
        } else if (target === 'commands') {
          await ctx.reloadCommands?.();
          await interaction.reply({ content: t(ctx.config.language, 'reload.commands') });
        }
      },
    },
    {
      name: 'debug',
      description: 'Toggle debug mode',
      module: 'developer',
      ownerOnly: true,
      options: [{ name: 'enabled', type: 5, required: true }],
      execute: async (ctx, interaction) => {
        const enabled = interaction.options.getBoolean('enabled', true);
        ctx.config.logging.level = enabled ? 'debug' : 'info';
        await interaction.reply({ embeds: [embed(ctx, 'Debug', `Debug mode: **${enabled}**`, 'info')] });
      },
    },
    {
      name: 'memory',
      description: 'Show memory usage',
      module: 'developer',
      ownerOnly: true,
      execute: async (ctx, interaction) => {
        const mem = process.memoryUsage();
        await interaction.reply({
          embeds: [embed(ctx, 'Memory', [
            `**Heap Used:** ${Math.round(mem.heapUsed / 1024 / 1024)}MB`,
            `**Heap Total:** ${Math.round(mem.heapTotal / 1024 / 1024)}MB`,
            `**RSS:** ${Math.round(mem.rss / 1024 / 1024)}MB`,
            `**External:** ${Math.round(mem.external / 1024 / 1024)}MB`,
          ].join('\n'))],
          ephemeral: true,
        });
      },
    },
    {
      name: 'cache',
      description: 'View cache stats',
      module: 'developer',
      ownerOnly: true,
      execute: async (ctx, interaction) => {
        devCache.set('lastCheck', Date.now());
        await interaction.reply({
          embeds: [embed(ctx, 'Cache', `Entries: ${devCache.size()}\nUptime: ${formatUptime(Date.now() - ctx.startedAt)}`)],
          ephemeral: true,
        });
      },
    },
    {
      name: 'dbbackup',
      description: 'Backup database',
      module: 'developer',
      ownerOnly: true,
      execute: async (ctx, interaction) => {
        const dest = `data/backup-${ctx.config.id}-${Date.now()}.db`;
        backupDatabase(ctx.config.database.driver === 'sqlite' ? (ctx.config.database as { path: string }).path : '', dest);
        await interaction.reply({ embeds: [embed(ctx, 'Backup', `Saved to \`${dest}\``, 'success')], ephemeral: true });
      },
    },
    {
      name: 'sql',
      description: 'Run a read-only SQL query',
      module: 'developer',
      ownerOnly: true,
      options: [{ name: 'query', type: 3, required: true }],
      execute: async (ctx, interaction) => {
        const query = interaction.options.getString('query', true);
        // SELECT only — we're silly, not suicidal
        if (!query.trim().toLowerCase().startsWith('select')) {
          await interaction.reply({ content: 'Read-only: SELECT queries only.', ephemeral: true });
          return;
        }
        try {
          const rows = getDb().prepare(query).all();
          const text = JSON.stringify(rows, null, 2).slice(0, 1900);
          await interaction.reply({ content: `\`\`\`json\n${text}\n\`\`\``, ephemeral: true });
        } catch (err) {
          await interaction.reply({ content: `SQL error: ${(err as Error).message}`, ephemeral: true });
        }
      },
    },
    {
      name: 'apistatus',
      description: 'Check API and service status',
      module: 'developer',
      ownerOnly: true,
      execute: async (ctx, interaction) => {
        let pythonStatus = 'disabled';
        if (ctx.config.python.enabled) {
          try {
            const res = await fetch(`${ctx.config.python.url}/health`);
            pythonStatus = res.ok ? 'online' : 'error';
          } catch {
            pythonStatus = 'offline';
          }
        }
        await interaction.reply({
          embeds: [embed(ctx, 'API Status', [
            `**Discord WS:** ${ctx.client.ws.status === 0 ? 'connected' : 'disconnected'}`,
            `**Ping:** ${ctx.client.ws.ping}ms`,
            `**Python sidecar:** ${pythonStatus}`,
            `**Lavalink:** ${ctx.config.lavalink.host}:${ctx.config.lavalink.port}`,
          ].join('\n'))],
          ephemeral: true,
        });
      },
    },
  ],
};
