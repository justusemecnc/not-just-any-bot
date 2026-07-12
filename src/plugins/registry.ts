import type { Plugin, ModuleDefinition } from '../commands/types.js';
import { ModuleLoader } from '../core/moduleLoader.js';
import type { BotContext } from '../commands/types.js';

const plugins = new Map<string, Plugin>();

export function registerPlugin(plugin: Plugin): void {
  plugins.set(plugin.name, plugin);
}

export function unregisterPlugin(name: string): void {
  plugins.delete(name);
}

export async function loadPlugins(ctx: BotContext, loader: ModuleLoader): Promise<void> {
  for (const plugin of plugins.values()) {
    await loader.loadModule(ctx, plugin as ModuleDefinition);
  }
}

export function listPlugins(): Plugin[] {
  return [...plugins.values()];
}
