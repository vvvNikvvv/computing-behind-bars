// Renders data/sources.csv on the Sources & Methodology page, grouped by category.
// Each source lists the program records that cite it (from programs.csv source_ids),
// linking to that program on the map.

(async function () {
  const el = document.getElementById("source-list");
  try {
    const [sources, programs] = await Promise.all([
      loadCSV("data/sources.csv"),
      loadCSV("data/programs.csv").catch(() => []),
    ]);

    const citedBy = {};
    for (const p of programs) {
      for (const id of (p.source_ids || "").split(";").map(s => s.trim()).filter(Boolean)) {
        (citedBy[id] ||= []).push(p);
      }
    }

    const groups = {};
    for (const s of sources) (groups[s.category || "Other"] ||= []).push(s);

    el.innerHTML = Object.keys(groups).sort().map(cat => `
      <h3>${escapeHTML(cat)}</h3>
      <ol class="sources">
        ${groups[cat].map(s => {
          const progs = citedBy[s.id] || [];
          return `
          <li id="${escapeHTML(s.id)}">
            <span class="muted">[${escapeHTML(s.id)}]</span>
            ${escapeHTML(s.author_org)}. (${escapeHTML(s.date || "n.d.")}).
            <a href="${escapeHTML(s.url)}" target="_blank" rel="noopener"><cite>${escapeHTML(s.title)}</cite></a>.
            ${progs.length ? `<span class="muted">Program record${progs.length > 1 ? "s" : ""}:
              ${progs.map(p => `<a href="map.html?focus=${encodeURIComponent(p.id)}" title="${escapeHTML(p.institution)}">${escapeHTML(p.id)}</a>`).join(", ")}.</span>` : ""}
            ${s.used_for ? `<span class="muted">Also used for: ${escapeHTML(s.used_for)}.</span>` : ""}
            ${s.notes ? `<span class="muted">${escapeHTML(s.notes)}</span>` : ""}
          </li>`;
        }).join("")}
      </ol>`).join("");

    document.getElementById("source-count").textContent = `${sources.length} sources`;

    // The list is drawn after the page loads, so the browser can't jump to
    // sources.html#S03 by itself. Do it here, and on later hash changes.
    const showHash = () => {
      el.querySelectorAll(".highlight").forEach(li => li.classList.remove("highlight"));
      const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (!target) return;
      target.classList.add("highlight");
      target.scrollIntoView({ block: "start" });
    };
    showHash();
    window.addEventListener("hashchange", showHash);
  } catch (err) {
    el.textContent = `${err.message}. If you opened this file directly, run a local server instead (see README).`;
  }
})();
