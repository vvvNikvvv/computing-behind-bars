// Explore the Map: loads data/programs.csv and data/sources.csv, draws one marker per
// facility, filters programs by type, credential, partner, state, status and keyword,
// summarizes the programs in view, and keeps the current view in the URL so it can be shared.
// Two state-level datasets (data/state-prisoners.csv, data/approved-peps.csv) can shade
// the states behind the markers for context.

// Program types, from most to least structured. A facility's marker color shows
// its most structured offering that matches the current filters.
// Colors: colorblind-validated categorical slots 1-4, assigned in fixed order.
const TYPES = [
  { key: "Degree pathway",            color: "#2a78d6", note: "Computing coursework within a degree program" },
  { key: "Certificate",               color: "#eb6834", note: "A structured certificate program" },
  { key: "Standalone course",         color: "#1baf7a", note: "Individual computing courses" },
  { key: "Other computing education", color: "#eda100", note: "Digital literacy, IT, or related training" },
];
const TYPE_RANK = Object.fromEntries(TYPES.map((t, i) => [t.key, i]));
const OTHER_COLOR = "#8a8a85";

const STATUS_LABEL = {
  verified: "Verified",
  historical: "Historical (no longer offered)",
  pending: "Pending verification",
  example: "Example record",
};

const FIELD_LABEL = {
  Computing: "Yes, a computing credential",
  "Non-computing": "No, a credential in another field",
  None: "No credential",
};

// Checkbox filter groups: URL parameter / input name, container, data column.
const GROUPS = [
  { name: "type",    el: "f-type",    field: "program_type" },
  { name: "field",   el: "f-field",   field: "credential_field" },
  { name: "partner", el: "f-partner", field: "partner_type" },
  { name: "status",  el: "f-status",  field: "verification_status" },
];

const STATE_NAME = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", PR: "Puerto Rico", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

// State shading ("Shade states by"). One gray ramp, light to dark, so the shading stays
// behind the colored program markers instead of competing with them.
const SHADE_RAMP = ["#ecebe6", "#d3d1c8", "#b3b0a5", "#8f8c81", "#6b685e"];
const BASE_FILL = "#e4e3de";
const NO_DATA_FILL = "#ffffff";
const SHADES = {
  prisoners: {
    title: "People in state prison, 2023",
    value: d => d.prisoners,
    breaks: [5000, 10000, 20000, 40000],
    labels: ["Under 5,000", "5,000–9,999", "10,000–19,999", "20,000–39,999", "40,000 or more"],
    source: "S24",
  },
  peps: {
    title: "Colleges approved for Pell in prison, 2026",
    value: d => d.colleges,
    breaks: [1, 2, 4, 7],
    labels: ["None", "1", "2–3", "4–6", "7 or more"],
    source: "S25",
  },
};

const state = {
  programs: [],
  sources: new Map(),
  markers: new Map(),   // facility key -> Leaflet marker
  defaults: {},         // group name -> Set of values checked by default
  focus: null,          // id of the program whose facility popup is open (shared in the URL)
  rebuilding: false,
  map: null,
  statesLayer: null,
  shadeLegend: null,
  stateData: new Map(), // state code -> { code, name, prisoners, note, colleges }
  matches: [],          // programs matching the current filters
};

init().catch(err => {
  document.getElementById("map-status").textContent =
    `${err.message}. If you opened this file directly, run a local server instead (see README).`;
  console.error(err);
});

async function init() {
  // The map still works without the optional files: popups then show source IDs only,
  // and state shading shows "No data".
  const optional = path => loadCSV(path).catch(err => { console.error(err); return null; });
  const [programs, sources, prisoners, peps] = await Promise.all([
    loadCSV("data/programs.csv"),
    optional("data/sources.csv"),
    optional("data/state-prisoners.csv"),
    optional("data/approved-peps.csv"),
  ]);
  state.programs = programs.filter(p => p.latitude && p.longitude);
  state.sources = new Map((sources || []).map(s => [s.id, s]));
  buildStateData(prisoners, peps);

  // Base map: U.S. state outlines stored in the repo (no tile service or API key needed).
  state.map = L.map("map", {
    scrollWheelZoom: false,
    zoomSnap: 0.25,
    minZoom: 2,
    maxZoom: 10,
    maxBounds: [[5, -200], [75, -50]],
    attributionControl: true,
  });
  state.map.attributionControl.setPrefix(false);
  state.map.createPane("states").style.zIndex = 350;

  const states = await (await fetch("data/us-states.geojson")).json();
  state.statesLayer = L.geoJSON(states, {
    pane: "states",
    style: stateStyle,
    attribution: 'State boundaries: U.S. Census Bureau, via <a href="https://github.com/topojson/us-atlas">us-atlas</a>',
    onEachFeature: (f, layer) => {
      // A function, so the numbers are current whenever the tooltip opens.
      layer.bindTooltip(() => stateTooltip(f.properties.name), { sticky: true, direction: "top", className: "state-tip" });
      layer.on("mouseover", () => layer.setStyle({ color: "#1f1f1d", weight: 2 }));
      layer.on("mouseout", () => layer.setStyle(stateStyle(f)));
    },
  }).addTo(state.map);

  // Start on the contiguous U.S.; Alaska, Hawaii and Puerto Rico are a short pan away.
  state.map.fitBounds([[24.4, -125], [49.5, -66.9]], { padding: [10, 10] });

  buildFilters();
  applyURL();
  buildLegend();
  buildShadeLegend();

  // Listeners are attached once here. (buildFilters() runs again on every reset, so
  // attaching them there added a duplicate set each time.)
  document.getElementById("filters").addEventListener("input", update);
  document.getElementById("reset-filters").addEventListener("click", () => {
    document.getElementById("filters").reset();
    buildFilters();
    state.focus = null;
    state.map.closePopup();
    update();
  });
  document.getElementById("copy-link").addEventListener("click", copyLink);

  update();

  if (state.focus) {
    const m = state.markers.get(facilityKey(programById(state.focus)));
    if (m) {
      state.map.setView(m.getLatLng(), 6);
      m.openPopup();
    }
  }
}

// ---------- Filters ----------

function uniqueValues(field) {
  return [...new Set(state.programs.map(p => p[field]).filter(Boolean))].sort();
}

function checkboxGroup(containerId, name, values, labelFor = v => v, checked = () => true) {
  const el = document.getElementById(containerId);
  el.innerHTML = values.map(v => `
    <label><input type="checkbox" name="${name}" value="${escapeHTML(v)}"${checked(v) ? " checked" : ""}>
    ${labelFor(v)}</label>`).join("");
  state.defaults[name] = new Set(values.filter(checked));
}

function buildFilters() {
  const typeValues = [...TYPES.map(t => t.key), ...uniqueValues("program_type").filter(v => !(v in TYPE_RANK))];
  checkboxGroup("f-type", "type", typeValues, v => {
    const t = TYPES.find(t => t.key === v);
    return `<span class="swatch" style="background:${t ? t.color : OTHER_COLOR}"></span>${escapeHTML(v)}`;
  });
  checkboxGroup("f-field", "field", uniqueValues("credential_field"), escapeHTML);
  checkboxGroup("f-partner", "partner", uniqueValues("partner_type"), escapeHTML);
  checkboxGroup("f-status", "status", uniqueValues("verification_status"),
    v => escapeHTML(STATUS_LABEL[v] || v), v => v !== "pending");

  const stateSel = document.getElementById("f-state");
  stateSel.innerHTML = `<option value="">All states</option>` +
    uniqueValues("state").map(s => `<option>${escapeHTML(s)}</option>`).join("");
}

function checkedValues(name) {
  return new Set([...document.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value));
}

function setChecked(name, values) {
  document.querySelectorAll(`input[name="${name}"]`).forEach(i => { i.checked = values.has(i.value); });
}

function currentFilter() {
  const f = {
    type: checkedValues("type"),
    field: checkedValues("field"),
    partner: checkedValues("partner"),
    status: checkedValues("status"),
    state: document.getElementById("f-state").value,
    q: document.getElementById("f-search").value.trim().toLowerCase(),
  };
  return p =>
    f.type.has(p.program_type) &&
    (!p.credential_field || f.field.has(p.credential_field)) &&
    (!p.partner_type || f.partner.has(p.partner_type)) &&
    f.status.has(p.verification_status) &&
    (!f.state || p.state === f.state) &&
    (!f.q || [p.institution, p.education_partner, p.computing_offering, p.city, p.description]
      .join(" ").toLowerCase().includes(f.q));
}

// ---------- Shareable URL ----------
// The URL lists only what differs from the defaults, e.g.
//   map.html?state=CA&type=Certificate&type=Degree+pathway&focus=CA-001&shade=prisoners
// A group with every box unticked is written as "type=" (an empty value).

function applyURL() {
  const params = new URLSearchParams(location.search);
  if (params.has("q")) document.getElementById("f-search").value = params.get("q");
  if (SHADES[params.get("shade")]) document.getElementById("f-shade").value = params.get("shade");
  if (params.has("state")) {
    const sel = document.getElementById("f-state");
    const want = params.get("state").toUpperCase();
    if ([...sel.options].some(o => o.value === want)) sel.value = want;
  }
  for (const g of GROUPS) {
    if (params.has(g.name)) setChecked(g.name, new Set(params.getAll(g.name)));
  }

  const focus = programById(params.get("focus"));
  if (focus) {
    state.focus = focus.id;
    // A link to a specific program should always show it, even if the
    // default filters would hide it (e.g. a pending record).
    if (!currentFilter()(focus)) {
      for (const g of GROUPS) {
        const box = [...document.querySelectorAll(`input[name="${g.name}"]`)].find(i => i.value === focus[g.field]);
        if (box) box.checked = true;
      }
      const sel = document.getElementById("f-state");
      if (sel.value && sel.value !== focus.state) sel.value = "";
      if (!currentFilter()(focus)) document.getElementById("f-search").value = "";
    }
  }
}

function writeURL() {
  const params = new URLSearchParams();
  const q = document.getElementById("f-search").value.trim();
  const st = document.getElementById("f-state").value;
  if (q) params.set("q", q);
  if (st) params.set("state", st);
  const shade = document.getElementById("f-shade").value;
  if (shade) params.set("shade", shade);
  for (const g of GROUPS) {
    const now = checkedValues(g.name), def = state.defaults[g.name] || new Set();
    const same = now.size === def.size && [...now].every(v => def.has(v));
    if (same) continue;
    if (!now.size) params.append(g.name, "");
    else now.forEach(v => params.append(g.name, v));
  }
  if (state.focus) params.set("focus", state.focus);
  const qs = params.toString();
  history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

async function copyLink() {
  const btn = document.getElementById("copy-link");
  const label = btn.textContent;
  try {
    await navigator.clipboard.writeText(location.href);
    btn.textContent = "Link copied";
  } catch {
    btn.textContent = "Copy failed: use the address bar";
  }
  setTimeout(() => { btn.textContent = label; }, 2000);
}

// ---------- Map + table ----------

function facilityKey(p) { return `${p.institution}|${p.state}`; }

function programById(id) { return id ? state.programs.find(p => p.id === id) : undefined; }

function update() {
  const matches = state.programs.filter(currentFilter());
  state.matches = matches;

  // Group matching programs by facility
  const facilities = new Map();
  for (const p of matches) {
    const k = facilityKey(p);
    if (!facilities.has(k)) facilities.set(k, []);
    facilities.get(k).push(p);
  }

  // Removing a marker closes its popup; don't treat that as the user closing it.
  state.rebuilding = true;
  state.markers.forEach(m => m.remove());
  state.markers.clear();

  for (const [key, progs] of facilities) {
    progs.sort((a, b) => (TYPE_RANK[a.program_type] ?? 99) - (TYPE_RANK[b.program_type] ?? 99));
    const top = TYPES.find(t => t.key === progs[0].program_type);
    const historicalOnly = progs.every(p => p.verification_status === "historical");
    const marker = L.circleMarker([+progs[0].latitude, +progs[0].longitude], {
      radius: 9,
      color: "#ffffff",
      weight: 2,
      fillColor: top ? top.color : OTHER_COLOR,
      fillOpacity: historicalOnly ? 0.4 : 0.95,
    })
      .bindPopup(popupHTML(progs), { maxWidth: 340 })
      .bindTooltip(escapeHTML(progs[0].institution))
      .on("popupopen", () => {
        if (state.rebuilding) return;
        if (!progs.some(p => p.id === state.focus)) state.focus = progs[0].id;
        writeURL();
      })
      .on("popupclose", () => {
        // Opening another facility closes this popup first; only clear our own focus.
        if (state.rebuilding || !progs.some(p => p.id === state.focus)) return;
        state.focus = null;
        writeURL();
      })
      .addTo(state.map);
    state.markers.set(key, marker);
  }

  // Keep the open popup open while filtering, as long as its facility is still shown.
  const focused = programById(state.focus);
  const focusMarker = focused && state.markers.get(facilityKey(focused));
  if (focusMarker) {
    focusMarker.getPopup().options.autoPan = false;
    focusMarker.openPopup();
    focusMarker.getPopup().options.autoPan = true;
  } else {
    state.focus = null;
  }
  state.rebuilding = false;

  const nFac = facilities.size, nProg = matches.length;
  document.getElementById("map-status").textContent =
    `Showing ${nProg} program${nProg === 1 ? "" : "s"} at ${nFac} facilit${nFac === 1 ? "y" : "ies"}.`;

  renderSummary(matches, facilities);
  renderTable(matches);
  renderStateTable(matches);
  shadeStates();
  writeURL();
}

// Sources for a program, from its source_ids column ("S01; S04") and data/sources.csv.
function programSources(p) {
  return (p.source_ids || "").split(";").map(s => s.trim()).filter(Boolean)
    .map(id => ({ id, ...(state.sources.get(id) || {}) }));
}

function sourceLinks(p) {
  return programSources(p).map(s => s.url
    ? `<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener">${escapeHTML(s.title || s.url)}</a>
       <a class="source-ref" href="sources.html#${encodeURIComponent(s.id)}" title="See ${escapeHTML(s.id)} in the resource list">[${escapeHTML(s.id)}]</a>`
    : `${escapeHTML(s.id)} <span class="muted">(not in the resource list)</span>`);
}

function popupHTML(progs) {
  const f = progs[0];
  return `
    <div class="popup">
      <h3>${escapeHTML(f.institution)}</h3>
      <p class="muted">${escapeHTML(f.city)}, ${escapeHTML(f.state)}</p>
      ${progs.map(p => {
        const links = sourceLinks(p);
        return `
        <div class="popup-program">
          <dl>
            <dt>Partner</dt><dd>${escapeHTML(p.education_partner)}${p.partner_type ? ` (${escapeHTML(p.partner_type)})` : ""}</dd>
            <dt>Computing offering</dt><dd>${escapeHTML(p.computing_offering)}</dd>
            <dt>Program type</dt><dd>${escapeHTML(p.program_type)}</dd>
            <dt>Credential</dt><dd>${escapeHTML(p.credential || "None")}${p.credential_field && p.credential_field !== "None" ? ` (${escapeHTML(p.credential_field.toLowerCase())} field)` : ""}</dd>
            <dt>Status</dt><dd>${escapeHTML(STATUS_LABEL[p.verification_status] || p.verification_status)}, checked ${escapeHTML(p.last_verified)}</dd>
          </dl>
          ${p.description ? `<p>${escapeHTML(p.description)}</p>` : ""}
          ${links.length ? `<p>Source${links.length > 1 ? "s" : ""}: ${links.join("; ")}</p>` : ""}
        </div>`;
      }).join("")}
    </div>`;
}

function renderTable(rows) {
  const tbody = document.querySelector("#program-table tbody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6">No programs match these filters.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(p => `
    <tr>
      <td><button class="linklike" data-key="${escapeHTML(facilityKey(p))}" data-id="${escapeHTML(p.id)}">${escapeHTML(p.institution)}</button></td>
      <td>${escapeHTML(p.state)}</td>
      <td>${escapeHTML(p.education_partner)}</td>
      <td>${escapeHTML(p.computing_offering)}</td>
      <td>${escapeHTML(p.program_type)}</td>
      <td>${programSources(p).map(s => s.url
        ? `<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener" title="${escapeHTML(s.title || "")}">${escapeHTML(s.id)}</a>`
        : escapeHTML(s.id)).join(", ")}</td>
    </tr>`).join("");

  tbody.querySelectorAll("button[data-key]").forEach(btn =>
    btn.addEventListener("click", () => {
      const m = state.markers.get(btn.dataset.key);
      if (!m) return;
      state.focus = btn.dataset.id;
      state.map.setView(m.getLatLng(), 7);
      m.openPopup();
      document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
    }));
}

// ---------- Summary panel ----------

function renderSummary(matches, facilities) {
  const count = field => new Set(matches.map(p => p[field]).filter(Boolean)).size;
  const kpis = [
    ["Programs", matches.length],
    ["Facilities", facilities.size],
    ["States", count("state")],
    ["Education partners", count("education_partner")],
    ["Per 100,000 people in state prison", ratePer100k(matches),
     "Programs shown ÷ people in state prison at year-end 2023 (BJS) × 100,000. With no state selected, " +
     "this uses all 50 states; D.C. has no state prison system and is left out. Counts documented programs only."],
  ];
  document.getElementById("summary-kpis").innerHTML = kpis.map(([label, value, tip]) => `
    <div class="kpi"${tip ? ` title="${escapeHTML(tip)}"` : ""}><div class="kpi-label">${label}</div><div class="kpi-value">${value.toLocaleString()}</div></div>`).join("");

  const tally = field => matches.reduce((m, p) => m.set(p[field], (m.get(p[field]) || 0) + 1), new Map());

  const byType = tally("program_type");
  const typeKeys = [...TYPES.map(t => t.key), ...[...byType.keys()].filter(k => !(k in TYPE_RANK))];
  renderBars("summary-type", typeKeys.map(k => ({
    label: k, value: byType.get(k) || 0, color: (TYPES.find(t => t.key === k) || {}).color || OTHER_COLOR,
  })), matches.length);

  const byField = tally("credential_field");
  const fieldKeys = [...Object.keys(FIELD_LABEL), ...[...byField.keys()].filter(k => k && !(k in FIELD_LABEL))];
  renderBars("summary-field", fieldKeys.map(k => ({
    label: FIELD_LABEL[k] || k, value: byField.get(k) || 0, color: "var(--muted)",
  })), matches.length);
}

function renderBars(containerId, rows, total) {
  const max = Math.max(1, ...rows.map(r => r.value));
  document.getElementById(containerId).innerHTML = rows.map(r => {
    const pct = total ? Math.round((r.value / total) * 100) : 0;
    const tip = `${r.label}: ${r.value} program${r.value === 1 ? "" : "s"} (${pct}% of those shown)`;
    return `
      <div class="bar-row" title="${escapeHTML(tip)}">
        <span class="bar-label">${escapeHTML(r.label)}</span>
        <span class="bar-track">
          <span class="bar" style="width:calc((100% - 2.5rem) * ${r.value / max}); background:${r.color}"></span>
          <span class="bar-value">${r.value}</span>
        </span>
      </div>`;
  }).join("");
}

// ---------- State context layers ----------

function buildStateData(prisoners, peps) {
  for (const [code, name] of Object.entries(STATE_NAME)) {
    state.stateData.set(code, { code, name, prisoners: null, note: "", colleges: null });
  }
  for (const r of prisoners || []) {
    const d = state.stateData.get(r.state);
    if (!d) continue;
    if (/^\d+$/.test(r.prisoners_2023)) d.prisoners = +r.prisoners_2023;
    d.note = r.notes || "";
  }
  if (peps) {
    // Count each college once per state, even if ED lists it more than once.
    const colleges = new Map();
    for (const r of peps) {
      if (!colleges.has(r.prison_state)) colleges.set(r.prison_state, new Set());
      colleges.get(r.prison_state).add(r.opeid);
    }
    state.stateData.forEach(d => { d.colleges = colleges.has(d.code) ? colleges.get(d.code).size : 0; });
  }
  for (const [key, shade] of Object.entries(SHADES)) {
    const has = [...state.stateData.values()].some(d => shade.value(d) != null);
    const opt = document.querySelector(`#f-shade option[value="${key}"]`);
    if (opt && !has) { opt.disabled = true; opt.textContent += " (data not available)"; }
  }
}

function stateByName(name) {
  return [...state.stateData.values()].find(d => d.name === name);
}

function stateFill(name) {
  const shade = SHADES[document.getElementById("f-shade").value];
  if (!shade) return BASE_FILL;
  const d = stateByName(name);
  const v = d ? shade.value(d) : null;
  if (v == null) return NO_DATA_FILL;
  return SHADE_RAMP[shade.breaks.filter(b => v >= b).length];
}

function stateStyle(f) {
  return { color: "#ffffff", weight: 1.2, fillColor: stateFill(f.properties.name), fillOpacity: 1 };
}

function shadeStates() {
  if (state.statesLayer) state.statesLayer.setStyle(stateStyle);
  renderShadeLegend();
}

function programsIn(code, matches = state.matches) {
  return matches.filter(p => p.state === code).length;
}

function ratePer100k(matches) {
  const sel = document.getElementById("f-state").value;
  let programs = 0, people = 0;
  if (sel) {
    programs = matches.length;
    people = state.stateData.get(sel)?.prisoners || 0;
  } else {
    state.stateData.forEach(d => {
      if (d.prisoners) { people += d.prisoners; programs += programsIn(d.code, matches); }
    });
  }
  return people ? formatRate(programs, people) : "n/a";
}

function formatRate(programs, people) {
  return (programs / people * 100000).toFixed(1);
}

function stateTooltip(name) {
  const d = stateByName(name);
  if (!d) return escapeHTML(name);
  const n = programsIn(d.code);
  const fmt = v => v == null ? "no data" : v.toLocaleString();
  return `<strong>${escapeHTML(name)}</strong><br>
    People in state prison (2023): ${fmt(d.prisoners)}<br>
    Colleges approved for Pell in prison: ${fmt(d.colleges)}<br>
    Computing programs shown: ${n}${n && d.prisoners ? ` (${formatRate(n, d.prisoners)} per 100,000)` : ""}
    ${d.note ? `<br><span class="muted">${escapeHTML(d.note)}</span>` : ""}`;
}

function renderStateTable(matches) {
  const tbody = document.querySelector("#state-table tbody");
  if (!tbody) return;
  const fmt = v => v == null ? "–" : v.toLocaleString();
  tbody.innerHTML = [...state.stateData.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(d => {
      const n = programsIn(d.code, matches);
      return `
      <tr>
        <td>${escapeHTML(d.name)}${d.note ? ` <span class="muted" title="${escapeHTML(d.note)}">*</span>` : ""}</td>
        <td class="num">${fmt(d.prisoners)}</td>
        <td class="num">${fmt(d.colleges)}</td>
        <td class="num">${n}</td>
        <td class="num">${n && d.prisoners ? formatRate(n, d.prisoners) : "–"}</td>
      </tr>`;
    }).join("");
}

function buildShadeLegend() {
  const legend = L.control({ position: "bottomleft" });
  legend.onAdd = () => {
    state.shadeLegend = L.DomUtil.create("div", "legend shade-legend");
    return state.shadeLegend;
  };
  legend.addTo(state.map);
}

function renderShadeLegend() {
  const div = state.shadeLegend;
  if (!div) return;
  const shade = SHADES[document.getElementById("f-shade").value];
  div.hidden = !shade;
  if (!shade) return;
  const row = (color, label) => `<div><span class="ramp" style="background:${color}"></span>${label}</div>`;
  div.innerHTML = `<strong>${shade.title}</strong>` +
    shade.labels.map((label, i) => row(SHADE_RAMP[i], label)).join("") +
    row(NO_DATA_FILL, "No data") +
    `<div class="muted">Source: <a href="sources.html#${shade.source}">${shade.source}</a></div>`;
}

function buildLegend() {
  const legend = L.control({ position: "bottomright" });
  legend.onAdd = () => {
    const div = L.DomUtil.create("div", "legend");
    div.innerHTML = `<strong>Most structured offering</strong>` +
      TYPES.map(t => `<div><span class="swatch" style="background:${t.color}"></span>${t.key}</div>`).join("") +
      `<div class="muted">Faded marker = historical program</div>`;
    return div;
  };
  legend.addTo(state.map);
}
