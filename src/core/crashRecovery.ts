interface RestartState {
  attempts: number;
  lastRestart: number;
}

export class CrashRecovery {
  private states = new Map<string, RestartState>();
  private baseDelay: number;
  private maxDelay: number;
  private maxAttempts: number;

  constructor(baseDelayMs = 2000, maxDelayMs = 30_000, maxAttempts = Infinity) {
    this.baseDelay = baseDelayMs;
    this.maxDelay = maxDelayMs;
    this.maxAttempts = maxAttempts;
  }

  getDelay(botId: string): number {
    const state = this.states.get(botId) ?? { attempts: 0, lastRestart: 0 };
    const delay = Math.min(this.baseDelay * Math.pow(1.5, state.attempts), this.maxDelay);
    return delay;
  }

  recordRestart(botId: string): boolean {
    const state = this.states.get(botId) ?? { attempts: 0, lastRestart: 0 };
    state.attempts++;
    state.lastRestart = Date.now();
    this.states.set(botId, state);
    return state.attempts <= this.maxAttempts;
  }

  recordSuccess(botId: string): void {
    this.states.delete(botId);
  }

  getAttempts(botId: string): number {
    return this.states.get(botId)?.attempts ?? 0;
  }
}
