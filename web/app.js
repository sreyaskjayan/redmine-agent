const $ = (id) => document.getElementById(id);

// Each view: API path, which field of the response holds the rows, and [heading, cell value] columns.
const VIEWS = {
  projects: {
    url: "/api/projects",
    key: "projects",
    columns: [
      ["Name", (p) => link(p.name, () => openProject(p))],
      ["Identifier", (p) => p.identifier],
      ["Description", (p) => shorten(p.description)],
    ],
  },
  issues: {
    url: "/api/issues",
    key: "issues",
    columns: [
      ["#", (i) => i.id],
      ["Subject", (i) => i.subject],
      ["Project", (i) => i.project],
      ["Tracker", (i) => i.tracker],
      ["Status", (i) => i.status],
      ["Priority", (i) => i.priority],
      ["Assignee", (i) => i.assigned_to],
      ["Updated", (i) => i.updated_on?.slice(0, 10)],
    ],
  },
  time: {
    url: "/api/time-entries",
    key: "entries",
    columns: [
      ["Date", (t) => t.date],
      ["Hours", (t) => t.hours],
      ["User", (t) => t.user],
      ["Project", (t) => t.project],
      ["Issue", (t) => (t.issue_id ? `#${t.issue_id}` : "")],
      ["Activity", (t) => t.activity],
      ["Comments", (t) => shorten(t.comments)],
    ],
  },
};

const state = { view: "projects", offset: 0, project: null };
let latestRequest = 0;

const shorten = (text = "") => (text.length > 140 ? `${text.slice(0, 140)}…` : text);

function link(text, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "link";
  button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}

// textContent / append only: Redmine text is never interpreted as HTML.
function row(cellTag, values) {
  const tr = document.createElement("tr");
  for (const value of values) {
    const cell = document.createElement(cellTag);
    cell.append(value ?? "");
    tr.append(cell);
  }
  return tr;
}

function query() {
  const params = new URLSearchParams({ offset: state.offset });
  const filters = $(`${state.view}-filters`);
  if (filters) {
    for (const [name, value] of new FormData(filters)) if (value) params.set(name, value);
  }
  if (state.view !== "projects" && state.project) params.set("project_id", state.project.id);
  return params;
}

async function load() {
  const request = ++latestRequest;
  const view = VIEWS[state.view];

  for (const button of document.querySelectorAll("nav button")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  }
  $("issues-filters").hidden = state.view !== "issues";
  $("time-filters").hidden = state.view !== "time";
  $("project-filter").hidden = state.view === "projects" || !state.project;
  $("project-name").textContent = state.project?.name ?? "";
  $("head").replaceChildren();
  $("rows").replaceChildren();
  $("prev").disabled = $("next").disabled = true;
  $("status").textContent = "Loading…";

  let res, data;
  try {
    res = await fetch(`${view.url}?${query()}`);
    data = await res.json();
  } catch {
    if (request === latestRequest) $("status").textContent = "Could not reach the server";
    return;
  }
  if (request !== latestRequest) return; // the user has moved on to another view or filter
  if (res.status === 401) return location.replace("/login.html");
  if (!res.ok) {
    $("status").textContent = data.error;
    return;
  }

  const items = data[view.key];
  $("head").replaceChildren(row("th", view.columns.map(([heading]) => heading)));
  $("rows").replaceChildren(...items.map((item) => row("td", view.columns.map(([, value]) => value(item)))));

  let summary = items.length
    ? `Showing ${state.offset + 1}-${state.offset + items.length} of ${data.total}`
    : "Nothing found";
  if (state.view === "time" && items.length) summary += `. Hours on this page: ${+data.hours_on_page.toFixed(2)}`;
  $("status").textContent = summary;
  $("prev").disabled = state.offset === 0;
  $("next").disabled = state.offset + items.length >= data.total;
  $("next").onclick = () => show({ offset: state.offset + data.limit });
  $("prev").onclick = () => show({ offset: Math.max(0, state.offset - data.limit) });
}

/** Changes what is displayed; anything other than paging starts again from the first page. */
function show(changes) {
  Object.assign(state, { offset: 0 }, changes);
  load();
}

function openProject(project) {
  show({ view: "issues", project });
}

for (const button of document.querySelectorAll("nav button")) {
  button.addEventListener("click", () => show({ view: button.dataset.view }));
}
for (const form of document.querySelectorAll(".filters")) {
  form.addEventListener("change", () => show({}));
  form.addEventListener("submit", (event) => event.preventDefault());
}
$("clear-project").addEventListener("click", () => show({ project: null }));

$("logout").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  location.replace("/login.html");
});

async function init() {
  const res = await fetch("/api/me");
  if (!res.ok) return location.replace("/login.html");
  const { user } = await res.json();
  $("name").textContent = user.name;
  $("app").hidden = false;
  load();
}

init();
