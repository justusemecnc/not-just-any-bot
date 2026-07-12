# Modules

Every module is a little kingdom. Toggle them off in `configs/<id>.json` if you want a quieter bot. Or don't. Chaos is valid.

```json
"modules": {
  "music": false
}
```

| Module | What it does | Stuff you might type |
|--------|----------------|----------------------|
| admin | Bot vitals, maintenance, blacklist | ping, uptime, stats, performance |
| moderation | Ban hammer and friends | ban, kick, timeout, warn, clear, jail, nickname |
| logging | "Who deleted what" energy | setlog + auto event logs |
| welcome | Hi bye here's a role | welcome, goodbye, placeholders |
| reactionRoles | Buttons and menus for roles | buttonroles, selectroles |
| utility | `/serverinfo` for people who ask anyway | serverinfo, poll, remind, calc, hash, color |
| tickets | Support tickets with dropdown panels | type_add, post, close, claim, transcript |
| giveaways | Free stuff, delayed gratification | giveaway, reroll, gend |
| levels | XP and leaderboard flex | rank, leaderboard, prestige |
| economy | Fake money, real grind | balance, daily, work, crime, slots |
| games | Small games while waiting for mods | rps, trivia, hangman, guess |
| fun | Jokes, roasts, 8ball, ship | joke, roast, rate, choose |
| music | Plays audio if Lavalink is alive | play, queue, skip, pause |
| developer | Owner toys, don't give these out | reload, debug, sql, dbbackup |
| counters | Channel names that update with member count | set, refresh, templates |
| counting | The "type 1, 2, 3" channel game | setup, post, debug rescue |
| messaging | Bot says things with fancy embeds | say, announce, embed |
| verification | Verify button, autorole, the usual | panel, forceverify, check |

If a command isn't showing, check the module is enabled, the bot restarted, and you have permission. The holy trinity of Discord bot debugging.