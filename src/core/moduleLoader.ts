import type { BotContext, ModuleDefinition } from '../commands/types.js';
import { CommandRegistry } from '../commands/registry.js';
import { adminModule } from '../modules/admin/index.js';
import { moderationModule } from '../modules/moderation/index.js';
import { loggingModule } from '../modules/logging/index.js';
import { welcomeModule } from '../modules/welcome/index.js';
import { reactionRolesModule } from '../modules/reactionRoles/index.js';
import { utilityModule } from '../modules/utility/index.js';
import { ticketsModule } from '../modules/tickets/index.js';
import { giveawaysModule } from '../modules/giveaways/index.js';
import { levelsModule } from '../modules/levels/index.js';
import { economyModule } from '../modules/economy/index.js';
import { gamesModule } from '../modules/games/index.js';
import { funModule } from '../modules/fun/index.js';
import { musicModule } from '../modules/music/index.js';
import { developerModule } from '../modules/developer/index.js';
import { countersModule } from '../modules/counters/index.js';
import { messagingModule } from '../modules/messaging/index.js';
import { verificationModule } from '../modules/verification/index.js';
import { countingModule } from '../modules/counting/index.js';

const BUILTIN_MODULES: ModuleDefinition[] = [
  adminModule,
  moderationModule,
  loggingModule,
  welcomeModule,
  reactionRolesModule,
  utilityModule,
  ticketsModule,
  giveawaysModule,
  levelsModule,
  economyModule,
  gamesModule,
  funModule,
  musicModule,
  developerModule,
  countersModule,
  messagingModule,
  verificationModule,
  countingModule,
];

export class ModuleLoader {
  registry = new CommandRegistry();
  private loaded = new Set<string>();
  private contexts = new Map<string, BotContext>();

  async loadAll(ctx: BotContext): Promise<void> {
    this.contexts.set(ctx.config.id, ctx);
    for (const mod of BUILTIN_MODULES) {
      await this.loadModule(ctx, mod);
    }
  }

  async loadModule(ctx: BotContext, mod: ModuleDefinition): Promise<void> {
    const modules = ctx.config.modules as Record<string, boolean>;
    if (modules[mod.name] === false) return;
    if (this.loaded.has(`${ctx.config.id}:${mod.name}`)) return;

    this.registry.registerModule(mod);
    if (mod.onLoad) await mod.onLoad(ctx);
    if (mod.registerEvents) mod.registerEvents(ctx);
    this.loaded.add(`${ctx.config.id}:${mod.name}`);
  }

  async reload(ctx: BotContext): Promise<void> {
    for (const key of [...this.loaded]) {
      if (key.startsWith(`${ctx.config.id}:`)) {
        const modName = key.split(':')[1]!;
        const mod = this.registry.modules.get(modName);
        if (mod?.onUnload) await mod.onUnload();
        this.registry.unregisterModule(modName);
        this.loaded.delete(key);
      }
    }
    await this.loadAll(ctx);
  }

  getRegistry(): CommandRegistry {
    return this.registry;
  }
}
