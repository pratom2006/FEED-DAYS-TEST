# FEED DAYS · Foundation

Use this guide throughout the repository. Keep the owner's conversation, player-facing text and handoffs in Thai unless asked otherwise. Keep identifiers and code comments consistent with nearby files.

## Choose the right game

- Check `git status -sb`, the branch and the requested scope. Preserve existing work. Start with [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for current architecture and [docs/CODEX.md](docs/CODEX.md) for commands and focused tests.
- Foundation is the active game. The online simulation and storage live in `online/*.mjs`. Its browser client in `online/public/` also serves solo through `play/start.js` and `play/solo.js`. The root `index.html` is a launcher.
- `classic.html`, the old Phaser scripts and `docs/history/` describe separate earlier work. Use them for Classic tasks only. Treat proposals in [ROADMAP.md](ROADMAP.md) as ideas until requested.
- Check the working version in `package.json`, the matching entry in `online/public/releases.json` and the relevant tests. Do not infer the deployed revision from a local branch.

## Work and verify

- Use an up-to-date Node.js 24.x. From the repository root, `npm run codex:check` checks a clean checkout in seconds. The core tests need no downloads, secrets, live accounts or external server.
- `npm run dev` starts an isolated multiplayer game on 127.0.0.1 with in-memory SQLite. Use disposable accounts. `npm start` uses the normal server configuration and may write persistent files.
- Run targeted tests from `online/` or use `npm --prefix online test -- skills.test.mjs` from root. Some tests depend on their working directory. Run `npm test` from root for both suites before delivering code changes. Check `git diff --check` and review changed files.
- Generate `play/engine.js` with `npm run build:solo` after changing shared rules or the engine version. Include any resulting diff. Keep Node storage and network adapters outside the generated client.
- For UI changes, check touch input, portrait and landscape, small screens and both clients where affected. Preserve simultaneous movement and combat, readable boss warnings and party health. Identify simulated checks separately from physical-device results.
- Keep server validation authoritative for items, damage, skills, cooldowns and rewards. Check both ends of sync changes. Protect existing saves and keep online, solo and Classic storage separate.
- Keep credentials, invite codes, SQLite files and backups out of Git. Use local fixtures for tests. Do not point load tests at hosted services.

## Delivery

Keep changes focused. Routine setup and documentation leave the game version unchanged. For releases, follow the version and hosting checks in [docs/CODEX.md](docs/CODEX.md). Follow the user's branch and release instructions. Distinguish a Git update from a verified deployment. Report changes, actual checks and remaining limitations.
