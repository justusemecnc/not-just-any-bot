# Not Just Any Bot

You know when your Discord server has that *one* bot that does `/ping` and then spiritually leaves the chat? Yeah. This is not that bot.

One codebase. Many bots. Each with its own personality, config, database, and questionable life choices. Run Nico Robin on one server, run someone else on another, and pretend you planned it that way.

Tickets, counting channels, announcements with twelve embed options, moderation, economy, giveaways, music (if you actually run Lavalink), and roughly a hundred slash commands grouped by module so Discord doesn't file a restraining order.

## Quick start (before you break prod)

```bash
npm install
cp .env.example .env
cp configs/example.json configs/mybot.json
# put your token in .env, your user id in the config, try not to paste it in #general
npm run dev
```

Bot token goes in `.env` as `BOT_<ID>_TOKEN`. Config goes in `configs/<id>.json`. Only `example.json` ships on GitHub — your real configs stay local because posting tokens is a personality disorder.

## What's in the box

- `src/` — the actual bot. TypeScript. Regrets included.
- `configs/` — one JSON per bot. clone `example.json`, don't commit your secrets.
- `python/` — optional sidecar for fancy images. totally optional. like vegetables.
- `data/` — SQLite per bot. auto-created. don't delete it mid-ticket unless you hate joy.

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Start with hot reload |
| `npm run build` | Compile TypeScript |
| `npm start` | Run the compiled build |
| `npm test` | Tests. shocking, I know. |
| `npm run typecheck` | Type check without the drama |

More detail in [docs/setup.md](docs/setup.md). Module list in [docs/modules.md](docs/modules.md). Comment tone in [docs/commentStyle.md](docs/commentStyle.md) if you're adding code and want to stay on-brand.

P.S. This is very much a living project. Expect missing polish, commands you forgot existed, and the occasional "I'll document that later" that never happened.