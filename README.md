# Computing Behind Bars

**Live site:** https://vvvnikvvv.github.io/computing-behind-bars

Computing Behind Bars is a public, interactive map of documented computing education programs in U.S. prisons: courses, certificates, and degree pathways, each linked to its sources. Users can filter programs by program type, whether the credential is in a computing field, partner type, state, and verification status. The site also has pages on history, context and research, and our methodology and sources.

It complements the Alliance for Higher Education in Prison's National Directory by adding computing-specific classifications.

## Course staff contact

Nik Virrey, nvirrey@ucsd.edu. This person will reply within 24 hours through Friday of finals week.

## Viewing the site

**Option 1 (easiest):** open the live site link above.

**Option 2 (run it locally):** you need Python 3 (`python3 --version` to check).

```bash
git clone https://github.com/vvvNikvvv/computing-behind-bars.git
cd computing-behind-bars
python3 -m http.server 8000
```

Then open <http://localhost:8000> in a browser. Press `Ctrl+C` in the terminal to stop the server.

> Opening `index.html` directly as a file (double-clicking it) will not load the map, because browsers block reading the data files from `file://` URLs. Use one of the options above.

There is nothing to install or build. The site is plain HTML, CSS, and JavaScript. [Leaflet](https://leafletjs.com) 1.9.4 is included in `vendor/`.

## Project structure

```
index.html          Home
map.html            Interactive map, filters, and table
history.html        Timeline and chart of program start years
context.html        Context and research
programs.html       Featured program profiles
sources.html        Methodology, limitations, resource list (from data/sources.csv)
data/programs.csv   Program dataset (one row per program)
data/sources.csv    Resource list
data/state-prisoners.csv  People in state prison by state, 2023 (BJS; map shading)
data/approved-peps.csv    Colleges with approved Prison Education Programs (ED, Sept 2026; map shading)
data/us-states.geojson  U.S. state outlines for the base map (U.S. Census Bureau via us-atlas, ISC license)
docs/data-dictionary.md   Column definitions and allowed values
js/site.js          Shared header and footer (maintenance note and AI disclosure live here)
js/map.js           Map, filters, state shading, summary panel, tables, and shareable URLs
js/history.js       Start-year chart on the History page
js/csv.js           CSV loader
js/sources.js       Renders the resource list
scripts/check_data.py  Checks data/*.csv against the data dictionary (python3 scripts/check_data.py)
.github/workflows/  Runs the data check on GitHub after each push
css/style.css       Styles
vendor/leaflet/     Leaflet map library (BSD-2-Clause)
```

## Adding or updating a program

1. Add its source to `data/sources.csv` if it isn't there yet, with the next free ID (`S01`, `S02`, …).
2. Add a row to `data/programs.csv` following `docs/data-dictionary.md`. Put the source ID(s) in `source_ids`.
3. Run `python3 scripts/check_data.py` and fix any errors.
4. Run the site locally and check that the marker appears and the popup is correct.
5. Update `lastUpdated` in `js/site.js`, then commit.

## Linking to a view of the map

The map keeps its filters and the open facility in the page address, so you can link to a specific view, for example from the History page:

- `map.html?focus=CA-001` opens the facility for program `CA-001`.
- `map.html?state=CA&type=Certificate` shows only certificates in California.
- `map.html?shade=prisoners` (or `shade=peps`) shades the states by prison population (or by colleges approved for Pell in prison).

Set up the view on the map, then click **Copy link to this view**. Sources can be linked as `sources.html#S03`.

## Deploying to GitHub Pages

Go to the repo's Settings → Pages, set Source to "Deploy from a branch," and choose branch `main` and folder `/ (root)`. The site goes live at `https://USERNAME.github.io/REPO/` within a few minutes.

## Resource list

The full resource list is on the live site at **Sources & Methodology** and in [`data/sources.csv`](data/sources.csv).

## Maintenance

- **Last updated:** December 5, 2026
- **Future updates:** This site was built for CSE 194 at UC San Diego in fall 2026. The team does not plan regular updates after the course. Corrections and missing programs can be sent to the contact below or opened as a GitHub issue.
- **Contact:** Nik Virrey, nvirrey@ucsd.edu

## AI disclosure

AI tools (Claude, by Anthropic) were used to help write code and edit text for this project. All program data and sources were found and verified by the team. Copies of our AI conversations are in [TODO: location, e.g. `docs/ai-conversations/`].

## Team

Barry
Henry
Pasha
Nik
Zachary

## Before final submission

- [ ] `python3 scripts/check_data.py --final` reports 0 errors
- [ ] All `example` rows deleted from `data/programs.csv` and `data/sources.csv`
- [ ] No `[TODO` left anywhere: run `grep -rn "TODO" --include=*.html --include=*.js --include=*.md .`
- [ ] At least 10 sources in `data/sources.csv`
- [ ] Contact, maintenance, and AI disclosure filled in, both here and in `js/site.js`
- [ ] A teammate cloned the repo fresh and followed this README word for word
- [ ] Live site checked in a private browser window, including on a phone
- [ ] Instructor and TA invited as collaborators
