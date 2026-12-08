// Shared header, navigation, and footer for every page.
// Edit SITE below to update the maintenance note and contact info everywhere at once.

const SITE = {
  title: "Computing Behind Bars",
  lastUpdated: "December 7, 2026",          // update whenever data or content changes
  updatePlan: "This site was built for CSE 194 at UC San Diego in fall 2026. The team does not plan regular updates after the course, but corrections are welcome.",
  contactName: "Nik Virrey",
  contactEmail: "nvirrey@ucsd.edu",
  repoUrl: "https://github.com/vvvNikvvv/computing-behind-bars",
};

// GitHub mark (Octicons, MIT license). Inherits the link color.
const GITHUB_ICON = `<svg class="gh-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
  <path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
</svg>`;

const PAGES = [
  ["index.html", "Home"],
  ["map.html", "Explore the Map"],
  ["history.html", "History"],
  ["context.html", "Context & Research"],
  ["programs.html", "Featured Programs"],
  ["sources.html", "Sources & Methodology"],
];

function renderChrome() {
  const here = location.pathname.split("/").pop() || "index.html";

  const header = document.createElement("header");
  header.className = "site-header";
  header.innerHTML = `
    <a class="site-title" href="index.html">${SITE.title}</a>
    <nav aria-label="Main">
      ${PAGES.map(([href, label]) =>
        `<a href="${href}"${href === here ? ' aria-current="page"' : ""}>${label}</a>`
      ).join("")}
    </nav>`;
  document.body.prepend(header);

  const footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML = `
    <section>
      <h2>Maintenance</h2>
      <p>Last updated ${SITE.lastUpdated}. ${SITE.updatePlan}
      Questions, corrections, or programs we've missed: ${SITE.contactName},
      <a href="mailto:${SITE.contactEmail}">${SITE.contactEmail}</a>.</p>
    </section>
    <section>
      <h2>AI disclosure</h2>
      <p>We used AI tools (Claude, by Anthropic) to help write code, draft and edit text, and
      search for candidate programs and sources. A team member checked every program record and
      source against the original source before marking it verified.</p>
    </section>
    <p class="fine">This map lists documented programs only and is not a complete census.
    See <a href="sources.html">Sources &amp; Methodology</a>.
    <a class="repo-link" href="${SITE.repoUrl}">${GITHUB_ICON}View source on GitHub</a></p>`;
  document.body.append(footer);
}

renderChrome();
