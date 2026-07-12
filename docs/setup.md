# Setup Guide

You know when you clone a repo and the README says "just run it" and then you need Node 47, three env files, and a blood pact? This one's closer to honest. Still read it.

## Requirements

- Node.js 22+ (older versions need not apply)
- npm
- Python 3.12+ — only if you want the image sidecar. skip it otherwise.
- Docker — only if you're doing production + Lavalink. also optional. like sleep.

## 1. Install dependencies

```bash
npm install
```

Go get a snack. npm is doing its thing.

## 2. Configure your bot(s)

Copy the examples. Do not commit your real config — `.gitignore` only keeps `example.json` on GitHub for a reason.

```bash
cp .env.example .env
cp configs/example.json configs/mybot.json
```

`.env` — your token lives here:

```
BOT_MYBOT_TOKEN=your_discord_bot_token
```

`configs/mybot.json` — set `"id": "mybot"` and put your Discord user ID under `owners` so you can actually run admin commands. revolutionary concept.

## 3. Run it

Dev mode (hot reload, for people who can't stop tweaking):

```bash
npm run dev
```

Production (for people who deploy and pray):

```bash
npm run build
npm start
```

## 4. Python sidecar (optional)

Fancy welcome images and rank cards. Skip if you like plain text and sadness.

```bash
cd python
pip install -r requirements.txt
uvicorn main:app --port 8787
```

Then in your bot config:

```json
"python": { "enabled": true, "url": "http://127.0.0.1:8787" }
```

## 5. Docker

For the full experience including Lavalink:

```bash
cd docker
docker compose up -d
```

## Multi-bot

Want two bots from one codebase? Of course you do.

1. `configs/anotherbot.json`
2. `BOT_ANOTHERBOT_TOKEN=...` in `.env`

Each bot gets its own worker process and SQLite file. They do not share drama.

## Slash commands

Commands sync to your guilds on ready. If you don't see new commands, `/developer reload` or restart the bot. Discord caches slash commands like it's a grudge.