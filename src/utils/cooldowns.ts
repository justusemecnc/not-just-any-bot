export class CooldownManager {
  private cooldowns = new Map<string, number>();

  isOnCooldown(key: string): boolean {
    const expires = this.cooldowns.get(key);
    if (!expires) return false;
    if (Date.now() >= expires) {
      this.cooldowns.delete(key);
      return false;
    }
    return true;
  }

  getRemaining(key: string): number {
    const expires = this.cooldowns.get(key);
    if (!expires) return 0;
    return Math.max(0, Math.ceil((expires - Date.now()) / 1000));
  }

  set(key: string, seconds: number): void {
    this.cooldowns.set(key, Date.now() + seconds * 1000);
  }
}
