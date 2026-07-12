type TaskFn = () => void | Promise<void>;

interface ScheduledTask {
  id: string;
  fn: TaskFn;
  intervalMs: number;
  timer: ReturnType<typeof setInterval> | null;
  lastRun: number;
}

export class TaskScheduler {
  private tasks = new Map<string, ScheduledTask>();

  schedule(id: string, fn: TaskFn, intervalMs: number): void {
    this.cancel(id);
    const task: ScheduledTask = { id, fn, intervalMs, timer: null, lastRun: 0 };
    task.timer = setInterval(() => this._run(task), intervalMs);
    this.tasks.set(id, task);
  }

  private async _run(task: ScheduledTask): Promise<void> {
    task.lastRun = Date.now();
    try {
      await task.fn();
    } catch (err) {
      console.error(`[scheduler] task ${task.id} exploded:`, err);
    }
  }

  cancel(id: string): void {
    const task = this.tasks.get(id);
    if (task?.timer) clearInterval(task.timer);
    this.tasks.delete(id);
  }

  cancelAll(): void {
    for (const id of this.tasks.keys()) this.cancel(id);
  }

  getStats(): { id: string; intervalMs: number; lastRun: number }[] {
    return [...this.tasks.values()].map((t) => ({
      id: t.id,
      intervalMs: t.intervalMs,
      lastRun: t.lastRun,
    }));
  }
}
