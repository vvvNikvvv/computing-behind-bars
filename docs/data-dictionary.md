# Data dictionary

The site reads `data/programs.csv` and `data/sources.csv`, plus two state-level datasets used to shade the map (see [State context layers](#state-context-layers)). Keep the column names exactly as written. Each row in `programs.csv` is one program at one facility, and a facility with several programs gets several rows. The map groups rows that share the same `institution` and `state` into one marker.

## programs.csv

| Column | Required | Allowed values / format | Notes |
|---|---|---|---|
| `id` | yes | e.g. `CA-001` | Unique and never reused. |
| `institution` | yes | text | Official facility name. Must be spelled the same way on every row for the same facility. |
| `city` | yes | text | |
| `state` | yes | two-letter code, e.g. `CA` | |
| `latitude` | yes | decimal, e.g. `32.5834` | The facility's location, from its public address. Right-click the spot in Google Maps to copy coordinates. |
| `longitude` | yes | decimal, e.g. `-116.9274` | Negative for the U.S. |
| `education_partner` | yes | text | The college, university, or nonprofit that runs the program. |
| `partner_type` | yes | `Public university`, `Private college`, `Community college`, `Nonprofit`, `Corrections department` | Add a new value only if the team agrees. It will appear as a filter automatically. |
| `computing_offering` | yes | text; separate items with `;` | e.g. `Intro to programming (CS1); Data structures` |
| `program_type` | yes | `Degree pathway`, `Certificate`, `Standalone course`, `Other computing education` | Must match exactly. These drive the marker colors. |
| `credential` | yes | e.g. `Associate degree`, `Bachelor's degree`, `Certificate`, `None` | |
| `credential_field` | yes | `Computing`, `Non-computing`, `None` | Is the credential itself in a computing field? A CS course inside a sociology BA is `Non-computing`. |
| `description` | yes | 1–3 neutral sentences | Describe, don't evaluate. |
| `start_year` | no | four-digit year, e.g. `2018`, or empty | The year the program started at this facility, **only if a cited source states it**. Leave empty rather than estimate. Drives the chart on the History page. |
| `source_ids` | yes | source IDs from `sources.csv`, separated by `;`, e.g. `S03` or `S03; S07` | The sources that support this record. Add the source to `sources.csv` first. The popup's link text and URL come from that file, and the resource list shows which records cite each source. |
| `last_verified` | yes | `YYYY-MM-DD` | The date a team member last checked the source. |
| `verification_status` | yes | `verified`, `pending`, `historical`, `example` | `pending` rows are hidden by default. Delete every `example` row before the final submission. |

## sources.csv

| Column | Notes |
|---|---|
| `id` | `S01`, `S02`, … Pages can link to a source with `sources.html#S01`. |
| `author_org` | Author(s) or organization. |
| `title` | Title of the page, report, or paper. |
| `date` | Publication date, or the year. Use `n.d.` if there is none. |
| `url` | Full link. |
| `category` | Groups the list on the site, e.g. `Program directory`, `University program page`, `Government / policy`, `Academic research`, `News`. |
| `used_for` | What *else* on the site this source supports, e.g. `History timeline (2023)`. Program records that cite it through `source_ids` are listed automatically, so don't repeat them here. Leave empty if it only supports program records. |
| `notes` | Known limitations of the source, if any. |

## State context layers

These two files shade the map by state ("Shade states by") and fill the state data table on the map page. They are not program records; they give context for where programs are. Each row of the shading cites its source in `sources.csv`.

### state-prisoners.csv (source S24)

| Column | Notes |
|---|---|
| `state` | Two-letter code. |
| `state_name` | Full name; must match the name in `us-states.geojson`. |
| `prisoners_2023` | People under the jurisdiction of the state's correctional authorities on December 31, 2023, any sentence status. From Bureau of Justice Statistics, *Prisoners in 2023 – Statistical Tables*, table 2. Whole number, no commas. Empty for D.C. (no state prison system). |
| `notes` | BJS footnotes that change the meaning of the count, e.g. states whose prisons and jails form one system. |

To update: take the newest *Prisoners in 20XX – Statistical Tables* from bjs.ojp.gov, replace the column (and rename it, also in `js/map.js` and `scripts/check_data.py`), and update S24. The 50 state rows should add up to the report's "State" total.

### approved-peps.csv (source S25)

One row per entry on the U.S. Department of Education's list of approved Prison Education Programs (studentaid.gov/data-center/school/pep), September 23, 2026 version. Exact duplicate rows in ED's file were dropped; repeated entries for the same college (e.g. "2nd request") were kept, and the map counts each college once per state by `opeid`.

| Column | Notes |
|---|---|
| `opeid` | ED's 8-digit institution ID. Keep leading zeros (format as text in a spreadsheet). |
| `institution` | As written by ED, including notes like "2nd request". |
| `locations` | ED's "City" column: where the program is offered, usually the prison's town. |
| `institution_state` | ED's "State" column: the college's state. |
| `prison_state` | The state the map counts this row in. Same as `institution_state` unless ED's row places the prison elsewhere; then `notes` says why. |
| `institution_type` | `Public` or `Non-Profit`, as written by ED. |
| `notes` | Why `prison_state` differs, if it does. |

ED notes that approved programs may not yet be operating, and the list does not say which subjects a program teaches, so this layer is not a count of computing programs.

## Checking the data

Run this from the repo folder after every edit:

```bash
python3 scripts/check_data.py
```

It checks all four files against this page: missing columns or values, values that are not on the allowed lists (including capitalization), duplicate IDs, coordinates that are not in the row's state, dates that a spreadsheet reformatted, source IDs that are not in `sources.csv`, and one facility spelled two ways. **Errors** must be fixed; **warnings** are worth a look but can be fine. Add `--final` before submitting: example rows then count as errors and fewer than 10 sources is an error.

The same check runs on GitHub after every push that changes `data/`. A red ✗ next to the commit means it found an error; click it to see which row.

## Editing the data in Google Sheets

1. Import the CSV into a Google Sheet (File → Import), edit it there, then go to File → Download → CSV.
2. Replace the file in `data/` and commit it.
3. Run `python3 scripts/check_data.py`. It catches renamed columns and reformatted dates.
