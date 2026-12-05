// History page: a dot chart of documented program start years (data/programs.csv,
// start_year column), with the Pell Grant milestones from the timeline marked.
// Each dot links to its program on the map.

(function () {
  // Same colors and order as js/map.js (TYPES). Keep in sync.
  const TYPES = [
    { key: "Degree pathway",            color: "#2a78d6" },
    { key: "Certificate",               color: "#eb6834" },
    { key: "Standalone course",         color: "#1baf7a" },
    { key: "Other computing education", color: "#eda100" },
  ];
  const OTHER_COLOR = "#8a8a85";
  const MILESTONES = [
    { year: 1994, label: "1994: Pell ban" },
    { year: 2015, label: "2015: Second Chance Pell" },
    { year: 2023, label: "2023: Pell restored" },
  ];
  const STATUS_LABEL = { verified: "Verified", historical: "Historical", pending: "Pending verification" };

  const el = document.getElementById("launch-chart");
  const pendingBox = document.getElementById("launch-pending");
  const note = document.getElementById("launch-note");
  let programs = [];

  loadCSV("data/programs.csv")
    .then(rows => { programs = rows; draw(); pendingBox.addEventListener("change", draw); })
    .catch(err => { el.textContent = `${err.message}. If you opened this file directly, run a local server instead (see README).`; });

  function draw() {
    const statuses = new Set(["verified", "historical", ...(pendingBox.checked ? ["pending"] : [])]);
    const inView = programs.filter(p => statuses.has(p.verification_status));
    const dated = inView.filter(p => /^\d{4}$/.test(p.start_year))
      .sort((a, b) => a.start_year - b.start_year || rank(a) - rank(b));

    const first = 1990, last = new Date().getFullYear();
    const W = 720, padL = 16, padR = 16, top = 34, dot = 7, step = 18;
    const perYear = {};
    dated.forEach(p => { perYear[p.start_year] = (perYear[p.start_year] || 0) + 1; });
    const tallest = Math.max(3, ...Object.values(perYear));
    const base = top + tallest * step + 8, H = base + 28;
    const x = y => padL + (y - first) / (last - first) * (W - padL - padR);

    const parts = [];
    // Milestones: recessive dashed rules with labels at the top.
    MILESTONES.forEach(m => {
      parts.push(`<line class="milestone" x1="${x(m.year)}" x2="${x(m.year)}" y1="${top - 8}" y2="${base}"/>`);
      parts.push(`<text class="milestone-label" x="${x(m.year)}" y="${top - 14}" text-anchor="middle">${m.label}</text>`);
    });
    // Axis
    parts.push(`<line class="axis" x1="${padL}" x2="${W - padR}" y1="${base}" y2="${base}"/>`);
    for (let y = first; y <= last; y += 5) {
      parts.push(`<text class="tick" x="${x(y)}" y="${base + 18}" text-anchor="middle">${y}</text>`);
    }
    // Dots, stacked within a year
    const seen = {};
    dated.forEach(p => {
      const i = seen[p.start_year] = (seen[p.start_year] || 0) + 1;
      const cx = x(+p.start_year), cy = base - 4 - dot - (i - 1) * step;
      const t = TYPES.find(t => t.key === p.program_type);
      const tip = `${p.start_year}: ${p.institution} (${p.state}), ${p.education_partner}. ${p.program_type}. ` +
        `${STATUS_LABEL[p.verification_status] || p.verification_status}. Select to open on the map.`;
      parts.push(`<a href="map.html?focus=${encodeURIComponent(p.id)}" aria-label="${escapeHTML(tip)}">
        <title>${escapeHTML(tip)}</title>
        <circle class="hit" cx="${cx}" cy="${cy}" r="${dot + 4}"/>
        <circle class="dot" cx="${cx}" cy="${cy}" r="${dot}" fill="${t ? t.color : OTHER_COLOR}"/>
      </a>`);
    });
    if (!dated.length) {
      parts.push(`<text class="empty" x="${W / 2}" y="${top + 20}" text-anchor="middle">` +
        (pendingBox.checked ? "No records have a start year yet." :
          "No verified records with a start year yet. Tick the box below to include drafts.") + `</text>`);
    }

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet">${parts.join("")}</svg>`;

    // Legend: only the types that appear (a single type needs none beyond the caption).
    const present = TYPES.filter(t => dated.some(p => p.program_type === t.key));
    const legend = present.length > 1 ? `<span class="launch-legend">${present.map(t =>
      `<span><span class="swatch" style="background:${t.color}"></span>${escapeHTML(t.key)}</span>`).join("")}</span>` : "";
    const undated = inView.length - dated.length;
    note.innerHTML = `${legend} ${dated.length} of ${inView.length} record${inView.length === 1 ? "" : "s"} shown` +
      (undated ? `; ${undated} ${undated === 1 ? "has" : "have"} no start year in ${undated === 1 ? "its" : "their"} sources.` : ".");
  }

  function rank(p) {
    const i = TYPES.findIndex(t => t.key === p.program_type);
    return i < 0 ? 99 : i;
  }
})();
