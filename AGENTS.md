# AGENTS.md

Guidelines for anyone changing this repo, human or AI agent.

## What this project is

A static site (Vite, plain JavaScript, HTML and CSS) deployed to GitHub Pages. The UI is in Chinese. Itineraries are built in the browser from curated data in `src/data.js` by the rules in `src/planner.js`. There is no backend, no API key and no runtime dependency.

## Principles

### KISS: keep it simple

- Plain JS, HTML and CSS. No UI framework, state library or CSS preprocessor.
- `src/planner.js` stays pure functions: no DOM, no network, no `Date.now()`. That keeps it easy to test with `node:test`.
- Prefer one obvious rule over a clever algorithm, and readable data over configuration.
- If a change needs a long explanation, look for a simpler change first.

### DRY: one source of truth

- Interests and destinations live only in `src/data.js`. The form builds its chips, quick picks and suggestions from that data.
- Validation lives only in `validateTrip()`, which returns the field and the message the UI shows.
- Colors, radii and shadows are CSS custom properties in `:root`. Don't hard-code them again.
- Adding a destination means adding data, not code.

### YAGNI: build only what is asked for

- No accounts, backend, analytics, sharing, i18n, dark mode or offline mode until someone asks for them.
- No new dependency unless it removes more code than it adds, and ask before adding one.
- No options, flags or abstractions for hypothetical future needs. Delete code that is no longer used.

## Working rules

- `npm test` and `npm run build` must pass. CI runs both on every pull request.
- Change `src/planner.js` or `src/data.js` together with tests in `tests/`.
- UI text is Simplified Chinese. Code, comments, commit messages, pull requests and docs are English.
- Destination data lists only well-known, long-standing places. Don't add prices or opening hours, which go out of date. Tags must come from `INTERESTS`.
- Never commit secrets. Everything in a static site is public.
- Check UI changes at phone (about 375 px) and desktop widths, with the keyboard as well as the mouse.
