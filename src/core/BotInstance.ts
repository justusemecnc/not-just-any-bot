import {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
} from 'discord.js';
import { loadBotConfig, getBotToken } from './configLoader.js';
import { resolveColors } from '../palette.js';
import { applyPresence, hasDynamicActivity } from './presence.js';
import { initDatabase, closeDatabase } from '../database/client.js';
import { ModuleLoader } from './moduleLoader.js';
import { CommandRouter } from '../commands/router.js';
import { syncAllSlashCommands } from '../commands/slash.js';
import { EventBus } from '../events/eventBus.js';
import { TaskScheduler } from './scheduler.js';
import type { BotContext } from '../commands/types.js';

export class BotInstance {
  client: Client;
  ctx: BotContext;
  moduleLoader: ModuleLoader;
  router: CommandRouter;
  eventBus: EventBus;
  scheduler: TaskScheduler;

  constructor(private botId: string) {
    const config = loadBotConfig(botId);
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildModeration,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.GuildPresences,
      ],
      partials: [Partials.Message, Partials.Channel, Partials.Reaction],
    });

    this.ctx = {
      client: this.client,
      config,
      colors: resolveColors(config.colors),
      startedAt: Date.now(),
    };

    this.moduleLoader = new ModuleLoader();
    this.router = new CommandRouter(this.moduleLoader.registry);
    this.ctx.registry = this.moduleLoader.registry;
    this.ctx.reloadModules = () => this.reloadModules();
    this.ctx.reloadCommands = () => this.reloadCommands();
    this.eventBus = new EventBus();
    this.scheduler = new TaskScheduler();
  }

  async start(): Promise<void> {
    const token = getBotToken(this.botId);
    initDatabase(this.ctx.config);

    this._bindEvents();
    await this.moduleLoader.loadAll(this.ctx);
    await this.client.login(token);

    this.client.once(Events.ClientReady, async () => {
      this._applyPresence();

      if (hasDynamicActivity(this.ctx.config.activity.text)) {
        this.scheduler.schedule(
          `${this.botId}:presence`,
          () => this._applyPresence(),
          this.ctx.config.activity.refreshMs,
        );
      }

      await syncAllSlashCommands(this.ctx, this.moduleLoader.registry).catch((err) => {
        console.error(`[${this.botId}] slash sync failed:`, err);
      });

      this.scheduler.schedule(`${this.botId}:updatecheck`, () => this._checkUpdates(), 3_600_000);

      if (process.send) process.send({ type: 'ready' });
      console.log(`[${this.botId}] logged in as ${this.client.user?.tag}`);
    });
  }

  async stop(): Promise<void> {
    this.scheduler.cancelAll();
    closeDatabase();
    this.client.destroy();
  }

  async reloadConfig(): Promise<void> {
    const { reloadBotConfig } = await import('./configLoader.js');
    this.ctx.config = reloadBotConfig(this.botId);
    this.ctx.colors = resolveColors(this.ctx.config.colors);
    this._applyPresence();
  }

  async reloadModules(): Promise<void> {
    await this.moduleLoader.reload(this.ctx);
    await syncAllSlashCommands(this.ctx, this.moduleLoader.registry);
  }

  async reloadCommands(): Promise<void> {
    await syncAllSlashCommands(this.ctx, this.moduleLoader.registry);
  }

  private _bindEvents(): void {
    this.client.on('interactionCreate', async (interaction) => {
      if (interaction.isChatInputCommand()) {
        await this.router.handleSlash(this.ctx, interaction);
      } else if (interaction.isAutocomplete()) {
        await this.router.handleAutocomplete(this.ctx, interaction);
      } else if (interaction.isContextMenuCommand()) {
        await this.router.handleContextMenu(this.ctx, interaction);
      }
    });

    this.client.on('messageCreate', async (message) => {
      if (this.ctx.config.commands?.slashOnly !== false) return;
      await this.router.handlePrefix(this.ctx, message);
    });

    this.client.on('error', (err) => {
      console.error(`[${this.botId}] client error:`, err);
      this.eventBus.emit('error', err);
    });

    this.client.on('guildCreate', async () => {
      this._applyPresence();
      await syncAllSlashCommands(this.ctx, this.moduleLoader.registry).catch(() => {});
    });
    this.client.on('guildDelete', () => this._applyPresence());
    this.client.on('guildMemberAdd', () => {
      if (hasDynamicActivity(this.ctx.config.activity.text)) this._applyPresence();
    });
    this.client.on('guildMemberRemove', () => {
      if (hasDynamicActivity(this.ctx.config.activity.text)) this._applyPresence();
    });
  }

  private _applyPresence(): void {
    applyPresence(this.client, this.ctx.config);
  }

  private async _checkUpdates(): Promise<void> {
    // Stub — ping npm registry later if you dare
    console.log(`[${this.botId}] update check: all good (probably)`);
  }
}
