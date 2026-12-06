# GitHub Wrapped

A developer year in code, presented as a timed, interactive story and a shareable PNG card. The visual design uses an editor and terminal theme.

## Run locally

This project has no package dependencies. Use Node.js 20 or later.

```sh
node scripts/build.mjs
```

`dist/index.html` can be served as a static preview. The signed-in GitHub routes require a server deployment. Vercel uses `api/handler.js` to run the bundled `dist/server/index.js` with project environment variables. The bundle is assembled from `worker/index.js` and the files in `dist/`.

## Data and privacy

- Public mode reads GitHub's public REST API directly in the browser. Commits come from commit search; pull requests are **PRs authored by the user and merged in the selected year**; repositories are **new public repositories created in the selected year**. These are different measures from GitHub's contribution calendar.
- Signed-in mode reads GitHub contribution data and any private repositories granted to the GitHub App. The app reports its counting basis on each story slide. Its private count is kept separate because it can overlap counted commits.
- A public summary link always loads public data. The private snapshot action creates a link containing the selected private statistics and repository name; anyone with that link can read them. The PNG card also contains the statistics shown in its preview.
- Each card automatically requests a short profile line from OpenRouter once per profile, year, and visibility mode on that device. The successful result is saved in browser local storage and reused on later visits; there is no regenerate control. Only aggregate statistics and language names are sent; repository names and GitHub tokens are excluded. If OpenRouter is unavailable, the card remains downloadable and displays that limitation. A failed request is not cached, so a later visit can try again.

The public GitHub API can return incomplete search results or rate limits. The interface marks incomplete results and displays errors instead of silently presenting them as exact.

## Story and sharing

Slides advance every 15 seconds, with pause/play, previous/next, skip, keyboard arrows, and touch swipe. Auto advance stops when the page is hidden and when reduced motion is enabled. The last page is an overall summary. Visitors can choose one of three editor colourways, select four verified highlights, and replace the OpenRouter caption with their own words. The card preview and exported PNG use the same canvas. Downloads wait for the profile line request to finish. X and LinkedIn buttons share the public summary URL.

After GitHub sign-in, a full-screen compilation view appears immediately while the app checks the session, reads the profile, counts contributions, and builds the story. Errors stay on that screen with retry or sign-in actions.

## Deployment settings

The Vercel project `github-wrapped` serves `wrapped.iamhaziqhalifi.my` and is connected to this repository's `main` branch. Pushes to `main` deploy through Vercel. `vercel.json` routes requests to `api/handler.js`, which runs the bundled server.

Configure the following environment variables in the Vercel project's Production environment:

| Variable | Purpose |
| --- | --- |
| `GITHUB_APP_CLIENT_ID` | GitHub App OAuth client ID |
| `GITHUB_APP_CLIENT_SECRET` | GitHub App OAuth client secret |
| `GITHUB_APP_SLUG` | GitHub App slug for repository installation |
| `SESSION_SECRET` | Random secret used to encrypt session cookies |
| `OPENROUTER_API_KEY` | Profile lines for cards and public summaries |
| `OPENROUTER_MODEL` | Optional OpenRouter model override |
| `PUBLIC_BASE_URL` | Public origin used in the OpenRouter referer header |

Never commit the actual values. The GitHub App callback URL must point to `/api/github/callback` on the deployed domain.

## Reference study

The interaction design was informed by [GitWrap](https://github.com/aftab-s/gitwrap). Its story code uses a `requestAnimationFrame` progress timer, pause on hold/hidden state, and swipe navigation; its export uses a fixed size card and native file sharing. This project implements those interaction patterns with its own editor themed presentation and canvas card. The public GitWrap repository was inspected with REA's static JavaScript analyzer. Its static result does not prove runtime behavior, so the interaction details were checked against the published source and live UI.
