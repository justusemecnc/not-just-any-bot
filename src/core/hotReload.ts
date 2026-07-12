import { watch, type FSWatcher } from 'fs';
import { join } from 'path';

type ReloadCallback = (type: 'config' | 'module' | 'language') => void | Promise<void>;

export class HotReload {
  private watchers: FSWatcher[] = [];
  private callbacks: ReloadCallback[] = [];

  onReload(cb: ReloadCallback): void {
    this.callbacks.push(cb);
  }

  watch(configsDir: string, srcDir: string): void {
    this.stop();

    const configWatcher = watch(configsDir, { persistent: true }, async () => {
      await this._notify('config');
    });
    this.watchers.push(configWatcher);

    const i18nDir = join(srcDir, 'i18n');
    const langWatcher = watch(i18nDir, { persistent: true }, async () => {
      await this._notify('language');
    });
    this.watchers.push(langWatcher);
  }

  private async _notify(type: 'config' | 'module' | 'language'): Promise<void> {
    for (const cb of this.callbacks) {
      await cb(type);
    }
  }

  async reloadModules(): Promise<void> {
    await this._notify('module');
  }

  stop(): void {
    for (const w of this.watchers) w.close();
    this.watchers = [];
  }
}
