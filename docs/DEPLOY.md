# CI and publishing to the web

The game is a static site: after `npm run build`, `dist/` holds one HTML file, one JS file and
one CSS file. Anything that can serve files can host it. We use **GitHub Pages** because it
lives next to the code, costs nothing extra and needs no secrets.

Everything is in one file: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

## What runs when

| Event                          | Job `Check and build` | Job `Deploy to GitHub Pages` |
| ------------------------------ | --------------------- | ---------------------------- |
| Pull request opened or updated | yes                   | no                           |
| Push to `main` (merged PR)     | yes                   | yes, if the build passed     |
| Manual run (Actions tab)       | yes                   | yes, when run on `main`      |

The PR run is your **CI gate**: the green tick or red cross on the PR is `npm run check`
(typecheck, lint, format, tests) plus `npm run build`, run on a clean Linux machine. It catches
"works on my machine" problems such as a forgotten `npm install` or a file not committed.

## The steps, and why

1. **`actions/checkout`** fetches the commit being tested.
2. **`actions/setup-node`** installs the Node version from `.nvmrc`, so CI and your PC run the
   same Node, and caches npm downloads between runs.
3. **`npm ci`** (not `npm install`) installs exactly the versions in `package-lock.json` and
   fails if the lock file is out of date. Builds are reproducible.
4. **`npm run check`** and **`npm run build`**: same commands you run locally.
5. **`upload-pages-artifact`** (main only) packs `dist/` as the site.
6. **`deploy-pages`** publishes it. It runs in a separate job that alone gets `pages: write`
   and `id-token: write`. The rest of the workflow can only read the repo (least privilege).
   `id-token` is OIDC: the job proves to Pages which repo and branch it came from, so no
   long-lived token or password is stored anywhere.

`concurrency` cancels an older run when you push again quickly, but never interrupts a deploy
halfway.

## Why no `base` change in `vite.config.ts`

Pages serves the game from a sub-path, `https://obeseczech.github.io/T-wars/`. Vite's default
`base: '/'` would make the page ask for `/assets/...` at the domain root and get 404s. The
config already has `base: './'`, so asset links are relative and work from any folder: the
Pages sub-path, a custom domain, or later inside a Tauri or Capacitor app.

## One-time setup on GitHub

1. Repo **Settings** → **Pages** → **Build and deployment** → **Source**: choose
   **GitHub Actions**. Without this the deploy job fails with "Not Found" / "Pages not
   enabled", because a workflow token is not allowed to switch Pages on by itself.
2. Private repo only: Pages for a **private** repo on a personal account needs **GitHub Pro**.
   On GitHub Free the Pages settings page tells you to upgrade or make the repo public. Either
   way, the published site itself is **public** to anyone with the link (private Pages sites
   exist only on GitHub Enterprise Cloud). The source code stays private if the repo is.
3. Re-run a failed deploy: **Actions** → **CI** → **Run workflow** on `main`.

The live URL also appears on the repo's main page under **Deployments** → **github-pages**.
