import { BotManager } from './core/BotManager.js';

const manager = new BotManager();

manager.startAll().catch((err) => {
  console.error('Failed to start bot manager:', err);
  process.exit(1);
});

process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await manager.shutdown();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await manager.shutdown();
  process.exit(0);
});
