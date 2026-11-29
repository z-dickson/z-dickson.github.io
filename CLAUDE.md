# Project: Zach Dickson — academic website

Personal academic website, live at **https://z-dickson.github.io**.

## Handoff context (read this first)

In July 2026 this site was **migrated from Quarto to the al-folio Jekyll theme**
(based on the template at `github.com/el-chinosauro/el-chinosauro.github.io`, which
is itself a fork of `alshedivat/al-folio`). All prior content was ported over. The
old Quarto site is preserved on the **`quarto-backup`** branch if anything needs to
be referenced or recovered.

If you're Claude Code picking this up on a fresh machine: just
`git clone https://github.com/z-dickson/z-dickson.github.io` (or `git pull`). The
repo is self-contained; there is no local/remote history mismatch anymore (that was
resolved during the migration).

## Tech stack

- **Jekyll + al-folio** (Ruby). Content is Markdown/Liquid; publications are BibTeX.
- **No local Ruby needed to deploy** — GitHub Actions builds and deploys on push.
- Local preview: **native Ruby on the Ubuntu machine** (set up July 2026, see below),
  **Docker** on the Mac (system Ruby there is too old).

## Deployment (how the site goes live)

1. Push to `master` → the **"Deploy site"** GitHub Actions workflow
   (`.github/workflows/deploy.yml`) builds the Jekyll site and pushes the built
   output to the **`gh-pages`** branch.
2. GitHub Pages serves from `gh-pages` (Settings → Pages → source = `gh-pages`, "legacy" build).

**Do not open or merge a pull request from `master` into `gh-pages`.** GitHub's
default branch for this repo is `gh-pages` (the built output), so after a push it
offers "Compare & pull request" for `master`. That PR always conflicts and is never
needed: pushing to `master` is the whole deployment. Close it if one gets opened.

**If the live site looks half-updated after a deploy** (new content, old styling),
it is the browser's cached stylesheet: hard-refresh (Ctrl+Shift+R). The stylesheet
URL carries a digest of `_sass/` (`_plugins/cache-bust.rb`) so that it changes
whenever the styles do; until November 2026 that digest was computed from a
directory that does not exist and never changed, which caused exactly this.

**If the live site does not update after a push**, check the "Deploy site" run under
the Actions tab. In November 2026 it failed for three pushes in a row at "Setup Ruby"
because `ubuntu-latest` had moved to Ubuntu 26.04, where the pinned Ruby 3.2.2 is not
available; the workflow now pins `ubuntu-24.04` and Ruby `3.2`.

**Known gotcha:** GitHub's own "pages build and deployment" step occasionally fails
with a transient `Deployment failed, try again later.` This is a GitHub-side error,
not a content problem — just **re-run the failed "pages build and deployment" run**
and the live site updates. The already-live site is unaffected while it retries.

## Local preview — native Ruby (Ubuntu machine, preferred there)

Set up July 2026 on the Ubuntu 24.04 machine (Ruby 3.2.3 + ruby-dev +
build-essential + imagemagick, all via apt). Gems are installed **outside the
Dropbox-synced repo** at `~/.local/share/mysite-gems` (via `.bundle/config`,
which is gitignored) so gem files don't churn Dropbox sync.

```bash
bin/serve            # = bundle exec jekyll serve --livereload
```

Open **http://localhost:4000**. Edits to content rebuild automatically and the
browser live-reloads; only `_config.yml` changes need a server restart. Build
takes ~5s.

First-time setup on a new Linux machine (and the `mini_racer` gotcha) is
documented in the comments at the top of `bin/serve`. In short: `mini_racer`
fails to link on Debian/Ubuntu because the `libv8-node` gem ships its static lib
under `x86_64-linux` while the linker looks under `x86_64-linux-gnu` — a symlink
between the two fixes it.

## Local preview with Docker (the Mac)

On the Mac (Apple Silicon), use **Docker Desktop** instead:

```bash
cd <repo>
docker compose up        # uses docker-compose.yml (prebuilt amirpourmand/al-folio image)
```

Then open **http://localhost:8080** (note: port **8080**, not the Jekyll default 4000).
Live-reload runs on port 35729. Stop with Ctrl-C, or `docker compose down`.

- `docker-compose.yml` mounts the repo into the container and sets
  `JEKYLL_ENV=development`. No Ruby/Jekyll install required on the host.
- First run pulls the image (a few minutes); later runs are fast.

## Where content lives (editing map)

| What | File(s) |
|------|---------|
| Homepage (name linking to the about page, animated figure; nothing else) | `_pages/home.md` (layout `_layouts/home.liquid`) |
| About page: bio, profile photo, news list | `_pages/about.md` (permalink `/about/`, layout `_layouts/about.liquid`) |
| Published papers | `_bibliography/papers.bib` |
| Under review / working papers | `_bibliography/working.bib` |
| Teaching (courses, PhD workshops) | `_pages/teaching.md` |
| Invited talks + slide links | `_pages/talks.md` |
| Language models & datasets | `_pages/data.md` (permalink `/data/`) |
| CV summary + PDF link | `_pages/cv.md` + `_data/cv.yml` (PDF: `assets/pdf/dickson_CV.pdf`) |
| News feed (shown on the about page and at `/news/`) | add a file in `_news/` (see existing ones) |
| Site name, email, URL, social handles | `_config.yml` |
| Coauthor auto-links | `_data/coauthors.yml` |
| Journal/venue badges (colors, URLs) | `_data/venues.yml` |
| PDFs / slide decks / images | `assets/pdf/`, `assets/html/`, `assets/img/` |
| Look & feel (type, colors, link/hover styles) | `_sass/_custom.scss` (loaded last), colors in `_sass/_themes.scss`, fonts in `_sass/_variables.scss` |
| Animated homepage figure | `assets/js/hero-figure.js`; data in `_data/hero_figure.json` (rebuild with `bin/build-hero-data.py`) |

## Design layer (added November 2026)

The stock al-folio look is overridden by **`_sass/_custom.scss`**, imported last in
`assets/css/main.scss`. Keep site-specific styling there rather than editing
`_sass/_base.scss`, so upstream theme files stay diffable.

- **Concept: the dot.** Every observation in a dataset is a dot, so the dot is the one
  recurring mark: the animated homepage figure is made of them, each page title ends
  in one, the current nav item has one under it, and papers and news items sit as
  points on a vertical time axis (hollow points on the working-papers page).
  Deliberately no cards, tiles, gradients, shadows or outlined buttons, and nothing
  tilted (an earlier draft tilted the photo and journal covers; that was rejected).
- **Homepage figure:** `assets/js/hero-figure.js` (vanilla JS on a canvas, no
  dependencies), markup in `_layouts/home.liquid`, switched on by `hero_figure: true`
  in `_pages/home.md`. About 1,800 dots morph through six charts of **real data**,
  **broadly one figure per piece of work** (PARTYPRESS has two, at the owner's request):
  1. PARTYPRESS working paper: press releases as lines of text, each mark coloured by
     policy topic (real sentence shares; the four most common topics get a colour).
  2. APSR 2024 (elite cues): a tile map of US states; dots are Google Trends
     interest in "liberate" on 17 April 2020, the three states named in the tweets
     highlighted.
  3. Comparative Political Studies 2024: the article's Figure 2, party families' net
     support for climate policy in their press releases by half-year (radical right
     in ink, below zero), with dot clusters sized by number of releases.
  4. APSR 2026 (NHS): one dot per GP practice in England that closed 2013-2023, on
     an outline of England.
  5. PARTYPRESS again: the article's Figure 2(b), what else press releases about
     energy talk about (climate or the economy), by quarter, with the two crisis
     events marked. (The site owner asked for this in place of the Lancet figure,
     so PARTYPRESS has two figures and the Lancet report none.)
  6. Political Communication 2024: the article's Figure 2, the share of members'
     COVID tweets opposing COVID policies by party and fortnight (party average as a
     line, dots filling the band one standard error either side).
  The order is deliberate: the three press-release figures (1, 3, 5) are spaced out
  so they do not run back to back. To reorder, move entries in the `FIGURES` list.
  - The numbers are in `_data/hero_figure.json`, inlined into the page by the layout.
    `bin/build-hero-data.py` regenerates it. Figure 6 comes from a public GitHub
    repo (`PolComm_2024_replication`); figures 1 to 5 read **project folders on the
    author's machine** (paths at the top of the
    script; needs pandas, pyarrow, shapely). If a folder is missing the script keeps
    that section from the existing JSON. It counts rows and copies published values;
    it does not re-estimate anything. Run prettier on the JSON afterwards.
  - Each figure's source line names the article and links to the publication (DOI,
    or the working-paper PDF), not to a data repo.
  - Captions, legends and sources are built in the `FIGURES` list in the script,
    mostly from the data, so they stay true if the data change.
  - Pointing at a state (figure 2), a half-year (3), a quarter (5) or a fortnight (6)
    shows its value;
    elsewhere the dots lean away from the pointer. It pauses off-screen, has a pager
    and a Pause button, and does not autoplay under `prefers-reduced-motion`.
    `/#figure-3` opens on a given figure, paused.
  - The homepage is deliberately just the name and the figure: no job title under
    the name, no bio and no news (those are on the about page). The name in the
    homepage heading links to the about page.
- **Navigation:** there is no separate "home" item; the name in the navbar links
  home (on the homepage that slot shows the social icons; the big name in the
  homepage heading links to the about page instead). The about page is an
  ordinary nav page with `nav_order: 0`.
- **Page accents:** each page sets `accent:` in its front matter (`blue`, `orange`,
  `aqua`, `yellow`, `magenta`); `_layouts/default.liquid` turns that into a body class
  and `--page-color`. These are the same five "series" colours the figure uses,
  defined for light and dark in `_sass/_variables.scss` (`$series-light`,
  `$series-dark`). Keep them as a set: they were checked for colour-blind separation.
- **No `calc()` with `var()` in the stylesheets.** The production build runs
  jekyll-minifier, which rewrites `calc(-1 * var(--x))` into invalid CSS; the browser
  then drops the declaration. In November 2026 this put the timeline dots on top of
  the news dates on the live site while the local preview looked fine. Use literal
  lengths (see the `--axis-*` variables in `_sass/_custom.scss`), and check layout
  changes against a production build: `JEKYLL_ENV=production bundle exec jekyll build`.
- **Type:** Young Serif for display (one weight), Libre Franklin for everything else,
  loaded from Google Fonts via `third_party_libraries.google_fonts` in `_config.yml`.
- **Layout settings:** `max_width` is 800px; the navbar collapses below 768px
  (`navbar-expand-md` in `_includes/header.liquid`) so the name and links fit on one
  line; the homepage news list is not a nested scroll box
  (`announcements.scrollable: false`).

## Publications system (al-folio BibTeX conventions)

Publications render from the `.bib` files via jekyll-scholar. Useful per-entry fields
(defined in `_config.yml` `filtered_bibtex_keywords`):

- `abbr` — venue badge; must match a key in `_data/venues.yml` (e.g. `APSR`, `CPS`,
  `PolComm`, `PoP`, `JEPP`, `LancetPH`).
- `preview` — thumbnail; a filename in `assets/img/publication_preview/` OR a full URL.
- `html` → "HTML" button (article link), `pdf` → "PDF" (file in `assets/pdf/` or URL),
  `supp` → "Supp", `code` → "Code", `slides`/`website` → their buttons.
- `bibtex_show={true}` → "Bib" popover. `abstract` → "Abs" popover.
- `note` — rendered as raw HTML on its own line (used here for **"Covered in:"** media
  coverage and replication/pre-analysis links, since those have no dedicated buttons).
- `doi` — enables altmetric/dimensions/scholar badges.
- The site shows the name as **Zach Dickson** (`first_name: Zach`, blank `middle_name` in `_config.yml`),
  but the `.bib` files keep the published form, "Zachary P.", so author lists and
  BibTeX exports match the journals.
- Author self-highlighting: entries use `author={Dickson, Zachary P. and ...}` and
  `_config.yml` `scholar.first_name/last_name` are set to match so the author's name
  is emphasized. Grouping is by `year`, descending. `max_author_limit: 3` collapses
  long author lists (e.g. the Lancet consortium paper) — click "N more authors" to expand.

Use **UTF-8 directly** for accented author names (e.g. `Klüver`, `Đorđe`), not LaTeX
macros — jekyll-scholar handles Unicode and it avoids build edge cases.

## CI checks (all must stay green)

Three workflows run on push/PR: `deploy` (build), `check` (prettier), `link-checker`
(lychee).

- **Prettier** (`prettier 3.1.1` + `@shopify/prettier-plugin-liquid 1.4.0`, config in
  `.prettierrc`) checks `.md/.yml/.html/.liquid/.scss/.js/.json`. To format after edits
  you need Node: `npm install` then `npx prettier . --write`.
- **Link checker** (lychee) checks links in `.md`/`.html`. `.lycheeignore` excludes
  third-party links embedded in the imported slide decks (paywalled/rate-limited/moved),
  author-local build paths, and `localhost` preview URLs (this file is scanned too, so
  any localhost link outside `.lycheeignore` would fail CI).
- The imported reveal.js/Quarto slide decks in **`assets/html/`** are treated as vendored
  artifacts — ignored by BOTH prettier (`.prettierignore`) and lychee. Don't lint them.

## Branches

- `master` — source of truth; deploys to the live site.
- `gh-pages` — built output, managed automatically by Actions (don't edit by hand).
- `quarto-backup` — the previous Quarto site, kept for reference/recovery.

## Optional TODOs / notes

- `_data/cv.yml` is a concise summary; the authoritative CV is the PDF
  (`assets/pdf/dickson_CV.pdf`). Expand the YAML if a richer on-page CV is wanted.
- `orcid_id` in `_config.yml` is blank — fill in if desired (enables an ORCID icon).
- No banner images are used (the template's default `sicilia.jpeg` was removed). Add
  `banner_image:` to a page's front matter + an image in `assets/img/` to reintroduce.
- This file is excluded from the built site (`_config.yml` `exclude`) and from prettier.
