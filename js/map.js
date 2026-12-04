// Explore the Map: loads data/programs.csv and data/sources.csv, draws one marker per
// facility, filters programs by type, credential, partner, state, status and keyword,
// summarizes the programs in view, and keeps the current view in the URL so it can be shared.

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

const state = {
  programs: [],
  sources: new Map(),
  markers: new Map(),   // facility key -> Leaflet marker
  defaults: {},         // group name -> Set of values checked by default
  focus: null,          // id of the program whose facility popup is open (shared in the URL)
  rebuilding: false,
  map: null,
};

init().catch(err => {
  document.getElementById("map-status").textContent =
    `${err.message}. If you opened this file directly, run a local server instead (see README).`;
  console.error(err);
});

async function init() {
  const [programs, sources] = await Promise.all([
    loadCSV("data/programs.csv"),
    // The map still works without the source list; popups then show source IDs only.
    loadCSV("data/sources.csv").catch(err => { console.error(err); return []; }),
  ]);
  state.programs = programs.filter(p => p.latitude && p.longitude);
  state.sources = new Map(sources.map(s => [s.id, s]));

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
  L.geoJSON(states, {
    pane: "states",
    style: { color: "#ffffff", weight: 1.2, fillColor: "#e4e3de", fillOpacity: 1 },
    attribution: 'State boundaries: U.S. Census Bureau, via <a href="https://github.com/topojson/us-atlas">us-atlas</a>',
    onEachFeature: (f, layer) => {
      layer.bindTooltip(f.properties.name, { sticky: true, direction: "top", className: "state-tip" });
      layer.on("mouseover", () => layer.setStyle({ fillColor: "#d3d2cc" }));
      layer.on("mouseout", () => layer.setStyle({ fillColor: "#e4e3de" }));
    },
  }).addTo(state.map);

  // Start on the contiguous U.S.; Alaska, Hawaii and Puerto Rico are a short pan away.
  state.map.fitBounds([[24.4, -125], [49.5, -66.9]], { padding: [10, 10] });

  buildFilters();
  applyURL();
  buildLegend();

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
//   map.html?state=CA&type=Certificate&type=Degree+pathway&focus=CA-001
// A group with every box unticked is written as "type=" (an empty value).

function applyURL() {
  const params = new URLSearchParams(location.search);
  if (params.has("q")) document.getElementById("f-search").value = params.get("q");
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
  ];
  document.getElementById("summary-kpis").innerHTML = kpis.map(([label, value]) => `
    <div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value">${value.toLocaleString()}</div></div>`).join("");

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
