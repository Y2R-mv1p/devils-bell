# Contributing to Devil’s Bell

Reproduce issues using public keywords or a synthetic research plan. Keep unpublished ideas, notification URLs, access tokens and local state out of issues, pull requests and screenshots.

## Development

Use Node.js 24 and `npm ci`. Run `npm start` for the local dashboard, or `npm run desktop` for the tray app. Use a separate `BELL_DATA` directory for experiments. Stop the previous instance before switching modes.

- `src/sources.js` contains source adapters and normalization. Register the type, implement a collector and report truncation explicitly. Send only public search terms. Avoid including URLs or response bodies in errors.
- `src/match.js` handles local ranking, duplicate identifiers and optional model review.
- `src/monitor.js` handles the schedule, coverage status and digest delivery.
- `src/state.js` validates inputs and redacts credentials. Keep endpoint-specific credentials tied to the configured endpoint.
- `public/ui.js` and `public/forms.js` contain labels and source selection. Supply both Chinese and English copy.
- `scripts/icons.js` regenerates the packaged icon and Lucide sprite. Preserve third-party notices.

Add offline fixtures for new providers, including empty results and error cases. Run `npm test` and `npm run test:ui`. The browser test uses Chrome and writes overview screenshots to `docs/`. Check diffs before committing. Never commit real reports.

## Release checks

Build with `npm run dist -- --publish never`. Test the package on the target platform with a disposable data directory. Verify a project can be saved, an interrupted source is reported, and the chosen notification service receives a test message. Keep large binaries out of Git.
