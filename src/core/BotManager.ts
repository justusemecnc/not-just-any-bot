import { fork, type ChildProcess } from 'child_process';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { discoverBotIds } from './configLoader.js';
import { CrashRecovery } from './crashRecovery.js';
import { HotReload } from './hotReload.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

interface WorkerState {
  process: ChildProcess;
  status: 'starting' | 'online' | 'stopped' | 'crashed';
  startedAt: number;
}

function resolveWorkerPath(): { path: string; execArgv: string[] } {
  const compiled = join(__dirname, '..', 'worker.js');
  if (existsSync(compiled)) return { path: compiled, execArgv: [] };
  const source = join(__dirname, '..', 'worker.ts');
  return { path: source, execArgv: ['--import', 'tsx'] };
}

export class BotManager {
  private workers = new Map<string, WorkerState>();
  private recovery = new CrashRecovery();
  private hotReload = new HotReload();
  private worker = resolveWorkerPath();

  async startAll(): Promise<void> {
    const ids = discoverBotIds();
    if (!ids.length) {
      console.log('No bot configs found in configs/. Add a JSON file (not example.json).');
      return;
    }
    for (const id of ids) {
      await this.start(id);
    }
    this.hotReload.watch(join(process.cwd(), 'configs'), join(process.cwd(), 'src'));
    this.hotReload.onReload(async (type) => {
      console.log(`[manager] hot-reload triggered: ${type}`);
      for (const id of this.workers.keys()) {
        if (type === 'config') this.restart(id);
      }
    });
  }

  async start(botId: string): Promise<void> {
    if (this.workers.has(botId)) return;

    // Each bot gets its own worker so one meltdown doesn't take the whole circus down.
    const worker = fork(this.worker.path, [], {
      execArgv: this.worker.execArgv,
      env: { ...process.env, BOT_ID: botId },
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
    });

    const state: WorkerState = { process: worker, status: 'starting', startedAt: Date.now() };
    this.workers.set(botId, state);

    worker.on('message', (msg: { type: string }) => {
      if (msg.type === 'ready') {
        state.status = 'online';
        this.recovery.recordSuccess(botId);
        console.log(`[manager] ${botId} is online`);
      }
    });

    worker.stdout?.on('data', (data) => process.stdout.write(`[${botId}] ${data}`));
    worker.stderr?.on('data', (data) => process.stderr.write(`[${botId}] ${data}`));

    worker.on('exit', (code) => {
      state.status = 'crashed';
      console.error(`[manager] ${botId} exited with code ${code}`);
      this._handleCrash(botId);
    });
  }

  async stop(botId: string): Promise<void> {
    const state = this.workers.get(botId);
    if (!state) return;
    state.status = 'stopped';
    state.process.kill('SIGTERM');
    this.workers.delete(botId);
    this.recovery.recordSuccess(botId);
  }

  async restart(botId: string): Promise<void> {
    await this.stop(botId);
    await this.start(botId);
  }

  getStatus(): { id: string; status: string; uptime: number }[] {
    return [...this.workers.entries()].map(([id, s]) => ({
      id,
      status: s.status,
      uptime: Date.now() - s.startedAt,
    }));
  }

  private async _handleCrash(botId: string): Promise<void> {
    this.workers.delete(botId);
    if (!this.recovery.recordRestart(botId)) {
      console.error(`[manager] ${botId} exceeded max restart attempts. Giving up.`);
      return;
    }
    const delay = this.recovery.getDelay(botId);
    console.log(`[manager] restarting ${botId} in ${delay}ms (attempt ${this.recovery.getAttempts(botId)})`);
    setTimeout(() => this.start(botId), delay);
  }

  async shutdown(): Promise<void> {
    this.hotReload.stop();
    for (const id of [...this.workers.keys()]) {
      await this.stop(id);
    }
  }
}
