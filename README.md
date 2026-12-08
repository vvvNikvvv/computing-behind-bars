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

- **Last updated:** December 7, 2026
- **Future updates:** This site was built for CSE 194 at UC San Diego in fall 2026. The team does not plan regular updates after the course. Corrections and missing programs can be sent to the contact below or opened as a GitHub issue.
- **Contact:** Nik Virrey, nvirrey@ucsd.edu

## Limitations

The map shows **documented** computing education programs in U.S. prisons. It is not a complete count. A shorter version of this list appears on the live site under **Sources & Methodology**.

**Gaps in coverage**

- **Documented programs only.** A program is listed only if we found a public source for it. A state or facility with no marker may still have programs. We just couldn't verify one.
- **Prisons not covered.** We did not systematically search federal prisons (Federal Bureau of Prisons), local jails, juvenile facilities, or immigration detention. Programs outside the U.S. are out of scope.
- **Facilities often unnamed.** Many nonprofits don't say publicly which facilities they work in, so some of their sites are missing.
- **Historical records.** 9 records are `historical` (the program existed at some point but may no longer run). No records are still `pending`.

**Biases in the sources**

- **News-heavy sources.** About 30 of our 77 sources are news stories, and most of the rest are launch announcements, graduation stories, or program pages. Programs that get press coverage, or whose organizations publicize their work, are overrepresented.
- **Thin evidence for some records.** A few rely on a single source, such as a funding request, a state program list with no course details, or Wikipedia. Each record links its sources so readers can judge them.
- **Outcome figures unverified.** Numbers like employment or recidivism rates usually come from the programs themselves, and we did not check them independently.

**How current the data is**

- **One-time snapshot.** Every record was last checked between December 5 and 7, 2026. Programs start, pause, and end often, especially when funding or a corrections department's policy changes. The team does not plan regular updates after the course.
- **Missing start years.** 48 of 73 records have no known start year. The History page chart shows only programs whose start year we could document, so it is not a complete timeline.
- **Different years in the context layers.** State shading uses BJS prison counts from 2023 and the Department of Education's approved Prison Education Programs list from September 2026.

**Assumptions we made**

- **Program type is the most structured offering.** A facility's marker color reflects its most structured program (degree pathway, then certificate, then standalone course). A facility with one degree pathway and several short courses shows as a degree pathway.
- **Credential field is judged separately.** It records whether the credential itself is in computing. A CS course that counts toward a sociology BA is a `Degree pathway` with a `Non-computing` credential.
- **"Computing" is defined broadly.** We counted coding, web and software development, networking and IT (such as Cisco courses), and some computer literacy courses. Others may draw the line differently, especially for computer literacy.
- **Approximate locations.** Markers sit at approximate facility locations.

**Conclusions the map does not support**

- **Don't read gaps as absence.** No marker in a state doesn't mean that state offers no computing education. For example, Texas has the largest state prison population and no documented program on our map, but that only means we found none publicly documented.
- **Don't rank states.** Differences between states partly reflect how much each state, college, or nonprofit publishes, not only how much education happens.
- **Don't infer scale or quality.** A marker shows that a program existed. It says nothing about how many students it serves, how often it runs, or how good it is.
- **Don't read the shading as a count of computing programs.** The approved Prison Education Programs layer shows colleges approved for Pell in prison. It does not say what subjects they teach, and some approved programs aren't operating yet.
- **Don't read the History chart as a growth curve.** Recent programs are easier to find online than older ones, so the chart overstates recent growth.

## AI disclosure

We used AI tools (Claude, by Anthropic) to help write the site's code, draft and edit its text, and search for candidate programs and sources. Records that AI found were added as pending drafts. A team member then checked every program record and source against the original source before marking it verified or historical. We also used Claude to help draft our presentation script and slides. Copies of our AI conversations are included in our final project submission.

## Team

Barry
Henry
Pasha
Nik
Zachary

## Before final submission

- [x] `python3 scripts/check_data.py --final` reports 0 errors
- [x] All `example` rows deleted from `data/programs.csv` and `data/sources.csv`
- [x] No `[TODO` left anywhere: run `grep -rn "TODO" --include=*.html --include=*.js --include=*.md .`
- [x] At least 10 sources in `data/sources.csv`
- [x] Contact, maintenance, and AI disclosure filled in, both here and in `js/site.js`
- [x] A teammate cloned the repo fresh and followed this README word for word
- [x] Live site checked in a private browser window, including on a phone
- [x] Instructor and TA invited as collaborators
