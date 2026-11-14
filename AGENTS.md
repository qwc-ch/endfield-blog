# AGENTS.md

Personal static blog: Astro 7 + Svelte 5 + Vite 8 + Tailwind 4 + @swup/astro (client-side page transitions). Everything is prerendered into `build/` (directory format), with `404.html` as fallback and `trailingSlash: 'always'`.

## Commands

- Use `pnpm`; the lockfile is pnpm-only.
- `pnpm dev` — Astro dev server.
- `pnpm check` — `astro check`; the only automated check. It is currently clean (0 errors / 0 warnings / 0 hints), keep it that way.
- `pnpm build` — static export into `build/`. It also fetches every friend RSS feed for `/circle.json` (and Bangumi collections for `/bangumi/`), so network failures can slow the build. Friend results are cached 12 h in gitignored `.circle-cache.json`; Bangumi in `.bangumi-cache.json` with stale-cache fallback.
- `pnpm preview` — serve the built `build/` directory.
- There is no test or lint script; don't invent one.

## Wiring

- Pages live in `src/pages/*.astro`. Content-only pages (home, posts, categories, about, bangumi, 404) fetch data in the frontmatter and render statically. Interactive pages (dynamic, circle, friends, timetable, guestbook) are a thin `.astro` shell (SEO + Layout) wrapping an island from `src/lib/components/pages/*.svelte` with `client:load`.
- Astro templates use JSX-like syntax only: `{condition && (...)}`, `{array.map(...)}`, `<Fragment>` — **not** Svelte's `{#if}` / `{#each}`.
- Content collections: `src/content.config.ts` (glob over `src/content/posts/*.md`; slug = filename without `.md`). Render with `render(entry)` → `{ Content, headings }`; heading ids come from rehype-slug via the `markdown.processor: unified(...)` option in `astro.config.mjs` (needs `@astrojs/markdown-remark` on Astro 7).
- `getStaticPaths` params must be the RAW string (e.g. `c.name`, `post.slug`) — Astro percent-encodes routes/filenames itself. Chinese slugs and category names stay unencoded there.
- `src/lib/posts.ts` holds pure helpers usable anywhere; `src/lib/posts.server.ts` imports `astro:content` and must only be imported from `.astro` frontmatter or endpoint modules. Dates may arrive as `Date` or string from YAML — normalize with the `iso()` pattern in `posts.server.ts`.
- Use the `#lib` → `src/lib` and `#config` → `src/config` aliases (tsconfig paths, natively supported by Astro).
- Site settings live in `src/config/*.ts`, re-exported from `src/config/index.ts`; import via `#config`. External services (Waline, Memos, Bangumi, Umami) use hardcoded public URLs; no `.env`.
- `src/lib/deploy.ts` imports `ci-info` (reads `process.env` at module load). Import it only in `.astro` frontmatter/endpoints and pass the result as a `deployTarget` prop to `Built.svelte`; never import it inside an island.
- `src/lib/fx.js` is browser-only, `@ts-nocheck`, excluded from tsconfig. `src/layouts/Layout.astro` imports it in its client `<script>`; `wirePage()` re-runs on `astro:page-load` (swup swaps). `wireReadouts` marks wired elements with dataset flags so repeated calls don't double-bind.
- swup: configured in `astro.config.mjs` (`theme: false`, containers `#swup-container`, `#swup-rail`, `#swup-drawer-rail`, `globalInstance: true`). The transition hook class is `transition-swup-*` (on the `<main>`); its CSS lives at the end of `src/lib/styles/site.css` (`html.is-changing/.is-animating`). Layout scripts re-check scroll state on `astro:after-swap`.
- Endpoints: `src/pages/{rss.xml,atom.xml,sitemap.xml,robots.txt,circle.json}.ts` use `export const GET: APIRoute` and are prerendered automatically in static mode.

## Content and comments

- Frontmatter and migration details are in `README.md` (the "迁移旧文章" section). Post images go under `static/posts/<slug>/`.
- Preserve Waline `path` identities: posts use `/posts/<slug>` (no trailing slash), dynamic items use `/dynamic/<id>/`, guestbook uses `/guestbook/`, friends use `/friends/`. Changing them orphans old comments.
- User-facing copy is Chinese; keep new UI text in Chinese.

## Styling

- Colors and components come from `src/lib/styles/endfield.css`. Page `<style>` blocks (`.astro` or `.svelte`) should only handle layout/spacing and prefer `--ef-*` tokens over color literals.
- `src/app.css` maps the kit tokens to Tailwind and disables `rounded-*`/`shadow-*` utilities by default. Kit classes are global (`ef-*`); target them from scoped styles with `:global(.ef-...)`.
- Style load order is controlled in `src/layouts/Layout.astro` frontmatter: `app.css` → `endfield.css` → `site.css`. Don't reorder casually.
- Variant settings (`data-ef-accent`, `data-ef-paper`, `data-ef-cut`, `data-ef-ground`) are set only on `<html>` in `src/layouts/Layout.astro`.
- `timetable` and `guestbook` are deliberate Firefly ports with local styles (including rounded cards); don't normalize them to the kit without checking intent.

## Avoid

- Editing generated/ignored `build/`, `.astro/`, `.circle-cache.json`, `.bangumi-cache.json`.
- Assuming a backend exists: comments, Memos, Bangumi, and analytics are client-side third-party calls; there is no runtime server or database.
- Importing `astro:content` / `#lib/*.server.ts` / `ci-info` from components that ship to the browser.

## Screenshots

- All screenshots live under `docs/` (subfolders allowed, e.g. `docs/shots/`); never scatter screenshot folders in the project root. Static assets that must ship (post images, og image) stay in `static/` — that's the Astro `publicDir`.
