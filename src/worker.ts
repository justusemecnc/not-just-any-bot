import { BotInstance } from './core/BotInstance.js';

const botId = process.env.BOT_ID;
if (!botId) {
  console.error('BOT_ID env var missing. Worker cannot start.');
  process.exit(1);
}

const instance = new BotInstance(botId);

instance.start().catch((err) => {
  console.error(`[${botId}] failed to start:`, err);
  process.exit(1);
});

process.on('SIGTERM', async () => {
  await instance.stop();
  process.exit(0);
});

process.on('message', async (msg: { type: string }) => {
  if (msg.type === 'reload-config') await instance.reloadConfig();
  if (msg.type === 'reload-modules') await instance.reloadModules();
});
