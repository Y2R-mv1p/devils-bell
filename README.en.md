<div align="center">
  <img src="public/bell.svg" width="84" alt="">
  <h1>Devil’s Bell</h1>
  <p>Daily alerts for papers that overlap with your research.</p>
  <p><a href="./README.md">简体中文</a> · <a href="./CONTRIBUTING.md">Contributing</a></p>
</div>

![Overview](docs/en.png)

Choose a different set of journals, preprint categories and feeds for each research project. Devil’s Bell checks them daily, removes duplicate papers, then shows which titles and abstracts deserve a closer read. You also receive a digest on quiet days, with explicit warnings for failed or truncated searches.

## Get started

Use Node.js 24 and npm. On Windows, use `npm.cmd` if PowerShell blocks scripts.

```sh
npm ci
npm run desktop
```

For the browser version, run `npm start` and open [the local dashboard](http://127.0.0.1:4317). Use only one instance per data directory. Switch languages in the top bar.

1. Open **Sample report** for a fictional preview that stays out of your project history.
2. Choose **New project**. Enter a public phrase such as `single cell imaging`. Put your private question, methods and distinctive terms in the research plan.
3. Select **Journals** and enter `Nature Methods` or `1548-7105`. Add other sources as needed, then click **Save & scan**.
4. Open **Notifications** and choose a daily start time in the displayed time zone. Save and test delivery. Scans start at 09:00 by default. The digest arrives after the scan finishes.
5. Browse **Matches** or open **Reports** to inspect the evidence, read the original and export a report as JSON. The latest 100 project reports are retained.

### Sources and limits

Each project supports 1–16 sources and a 1–31 day lookback. The default is seven days. Date filters use UTC. Search services return up to 100 records per query. Feeds provide at most 500 entries and may retain much less.

| Source | Scope |
| --- | --- |
| [arXiv](https://info.arxiv.org/help/api/user-manual.html) | Search a phrase, optionally within a category. Category RSS is a partial fallback if the API fails. |
| [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/rest-api-filters/) | Search bibliographic metadata or monitor a journal by electronic ISSN or exact name. Uses record creation date. |
| PubMed | Search recent database entries and retrieve article abstracts. |
| OpenAlex | Search by publication date. An optional API key is available in Models. |
| RSS and Atom | Enter actual feed URLs for labs, conferences, journals or preprint services. Undated entries remain eligible. |
| GitHub | Search recent repositories by keyword and creation date. |

### Matching and privacy

Each project keeps hashes of DOIs and normalized titles for 90 days. Editing the search phrase or plan clears that project's match history for rescanning. Local ranking uses term coverage, additional plan terms and title hits. Chinese text is split into character pairs. Include terms in the language of your target papers.

Optional AI review uses an OpenAI-compatible chat completions endpoint. A local Ollama base URL can be `http://127.0.0.1:11434/v1`. Select an installed model that follows JSON instructions. By default, only the top five new candidates per project are sent for review. The limit is adjustable up to 30. Other records retain their local scores. AI failures are flagged.

Scores of 25–59 are related, 60–79 are priority, and 80+ are high. Title-only records are capped at 59. Use scores as reading priorities. Limited coverage, missing abstracts and different terminology can cause missed papers. Always verify novelty claims against original sources.

**AI is off by default.** Search services receive public query information. Enabling AI sends the private plan and search terms of every project plus candidate titles and abstracts to your chosen endpoint. Fees may apply. Push messages contain counts and status only. Settings, keys and plans are stored in plain text under `~/.devils-bell/watch.json` or in `BELL_DATA`. Keep that folder and report exports private. Use trusted endpoints and feeds.

### Notifications and deployment

Closing the desktop window leaves the tray process running. Installed Windows and macOS builds support launch at login. In a browser, keep the tab open and grant notification permission. The scheduler checks every 15 seconds and catches up on missed runs within the current day. A first project saved without scanning after the day's reminder starts the next day.

For mobile alerts, subscribe to an access-controlled ntfy topic and enter the full topic URL, use a Bark device URL, or provide a Telegram bot token and chat ID. Test saved settings. A powered-off computer cannot send alerts. For continuous service on a separate host, run `docker compose up -d --build` and configure `TZ` in `compose.yaml`. Data lives in a named volume.

The dashboard is for one trusted user and has no login. Keep the host port bound to loopback. Access a remote deployment using `ssh -L 4317:127.0.0.1:4317 user@host` and open the dashboard locally. Loopback inside Docker refers to the container itself.

### Build

```sh
npm test
npm run test:ui
npm run dist -- --publish never
```

UI tests require Chrome. Build artifacts are unsigned and written to `release/`. Run the **Checks** workflow manually to produce Windows, macOS and Linux artifacts without publishing a release.

[MIT license](LICENSE) · [Lucide attribution](LICENSE.lucide)
