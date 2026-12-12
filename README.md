# TravelPlan

Enter a destination, travel dates, number of travelers and interests, and get a day-by-day itinerary. The web UI is in Chinese.

Live site: https://gardenia-ho.github.io/travelplan/

It is a static site with no backend and no API key, deployed to GitHub Pages.

## How itinerary generation works

Everything runs in the browser:

- `src/data.js` holds curated places for 10 cities (京都, 东京, 大阪, 首尔, 曼谷, 新加坡, 北京, 上海, 成都, 香港). Each place has an area, a kind (sight, food or night) and interest tags.
- `src/planner.js` builds the plan. Each day starts from the best-matching sight, then fills lunch, the afternoon and dinner preferring the same area, so the day stays in one part of town. Interests raise a place's score, trips with children favour kid-friendly places and skip evenings, trips of 4 days or more get one day trip, the first and last days leave time for arrival and departure, and weekend-only places only land on weekends.
- The result is repeatable for the same input. "换一版" (another version) changes the tie-breaks to give a different plan.
- For a city that isn't in the data, the page builds a generic plan from the same rules and says so.

## Stack

- [Vite](https://vite.dev) for the dev server and static build
- Plain JavaScript, HTML and CSS, no runtime dependencies

See [AGENTS.md](AGENTS.md) for the development principles (KISS, DRY, YAGNI) and working rules.

## Run locally

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173).

Other scripts:

```bash
npm test         # unit tests (node:test)
npm run build    # static build into dist/
npm run preview  # serve the built site locally
```

## Deploy to GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the site on every push to `main`. In **Settings → Pages**, the source must be **GitHub Actions**.

## Project layout

```
index.html            page markup and meta tags (Chinese UI)
public/               favicon, touch icon and social share image
src/data.js           interests and curated destination data
src/planner.js        validation and the itinerary rules (pure functions)
src/main.js           form handling and rendering
src/style.css         styles
tests/                unit tests for the data and the planner
.github/workflows/    CI for pull requests and the Pages deployment
```
