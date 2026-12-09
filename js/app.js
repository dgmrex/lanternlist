import { FEATURED_SLUGS, FORM_EMAIL, PAYMENT_LINK } from "./config.js";
import {
  addDays,
  buildCalendar,
  countdownParts,
  countdownPhrase,
  daysBetween,
  fileSlug,
  formatFull,
  formatRange,
  parseISODate,
  todayDate,
  todayISO,
  urgency,
} from "./calendar.js";

const STORAGE_KEY = "lanternlist.savedCons";

const COUNTRY_NAMES = {
  US: "United States",
  CA: "Canada",
  MX: "Mexico",
  PR: "Puerto Rico",
  JM: "Jamaica",
  ONLINE: "Online",
};

const STATE_NAMES = {
  "US:AL": "Alabama",
  "US:AK": "Alaska",
  "US:AZ": "Arizona",
  "US:AR": "Arkansas",
  "US:CA": "California",
  "US:CO": "Colorado",
  "US:CT": "Connecticut",
  "US:DE": "Delaware",
  "US:DC": "District of Columbia",
  "US:FL": "Florida",
  "US:GA": "Georgia",
  "US:HI": "Hawaii",
  "US:ID": "Idaho",
  "US:IL": "Illinois",
  "US:IN": "Indiana",
  "US:IA": "Iowa",
  "US:KS": "Kansas",
  "US:KY": "Kentucky",
  "US:LA": "Louisiana",
  "US:ME": "Maine",
  "US:MD": "Maryland",
  "US:MA": "Massachusetts",
  "US:MI": "Michigan",
  "US:MN": "Minnesota",
  "US:MS": "Mississippi",
  "US:MO": "Missouri",
  "US:MT": "Montana",
  "US:NE": "Nebraska",
  "US:NV": "Nevada",
  "US:NH": "New Hampshire",
  "US:NJ": "New Jersey",
  "US:NM": "New Mexico",
  "US:NY": "New York",
  "US:NC": "North Carolina",
  "US:ND": "North Dakota",
  "US:OH": "Ohio",
  "US:OK": "Oklahoma",
  "US:OR": "Oregon",
  "US:PA": "Pennsylvania",
  "US:RI": "Rhode Island",
  "US:SC": "South Carolina",
  "US:SD": "South Dakota",
  "US:TN": "Tennessee",
  "US:TX": "Texas",
  "US:UT": "Utah",
  "US:VT": "Vermont",
  "US:VA": "Virginia",
  "US:WA": "Washington",
  "US:WV": "West Virginia",
  "US:WI": "Wisconsin",
  "US:WY": "Wyoming",
  "CA:AB": "Alberta",
  "CA:BC": "British Columbia",
  "CA:MB": "Manitoba",
  "CA:NB": "New Brunswick",
  "CA:NL": "Newfoundland and Labrador",
  "CA:NS": "Nova Scotia",
  "CA:NT": "Northwest Territories",
  "CA:NU": "Nunavut",
  "CA:ON": "Ontario",
  "CA:PE": "Prince Edward Island",
  "CA:QC": "Quebec",
  "CA:SK": "Saskatchewan",
  "CA:YT": "Yukon",
  "MX:AGU": "Aguascalientes",
  "MX:BCN": "Baja California",
  "MX:BCS": "Baja California Sur",
  "MX:CAM": "Campeche",
  "MX:CHP": "Chiapas",
  "MX:CHH": "Chihuahua",
  "MX:CMX": "Mexico City",
  "MX:COA": "Coahuila",
  "MX:COL": "Colima",
  "MX:DUR": "Durango",
  "MX:GUA": "Guanajuato",
  "MX:GRO": "Guerrero",
  "MX:HID": "Hidalgo",
  "MX:JAL": "Jalisco",
  "MX:MEX": "México",
  "MX:MIC": "Michoacán",
  "MX:MOR": "Morelos",
  "MX:NAY": "Nayarit",
  "MX:NLE": "Nuevo León",
  "MX:OAX": "Oaxaca",
  "MX:PUE": "Puebla",
  "MX:QUE": "Querétaro",
  "MX:ROO": "Quintana Roo",
  "MX:SLP": "San Luis Potosí",
  "MX:SIN": "Sinaloa",
  "MX:SON": "Sonora",
  "MX:TAB": "Tabasco",
  "MX:TAM": "Tamaulipas",
  "MX:TLA": "Tlaxcala",
  "MX:VER": "Veracruz",
  "MX:YUC": "Yucatán",
  "MX:ZAC": "Zacatecas",
};

const GAME_LABELS = {
  rpg: "Role-playing games",
  board: "Board games",
  card: "Card games",
  minis: "Miniatures",
  cosplay: "Cosplay",
  video: "Video games",
  puzzles: "Puzzles",
  figures: "Figures",
  trains: "Trains",
  bricks: "Bricks",
  retro: "Retro",
  comics: "Comics",
  anime: "Anime",
  scifi: "Sci-fi and fantasy",
};

const STATUS_LABELS = {
  verified: "Dates checked",
  listed: "From a listing",
  expected: "Usual time",
  conflict: "Sources disagree",
};

const TYPE_LABELS = {
  badge_registration: "Badges",
  hotel: "Hotel",
  gm_submission: "GM submission",
  event_registration: "Event registration",
};

const REGION_ORDER = ["Northeast", "Midwest", "South", "West", "Canada", "Mexico", "Caribbean", "Online"];

let cons = [];
let deadlines = [];
let saved = [];
let viewingShared = false;
const consBySlug = new Map();
const deadlineByKey = new Map();

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function safeUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch {
    /* not a url */
  }
  return "";
}

function isHttp(url) {
  return safeUrl(url) !== "";
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || "");
}

function prefersReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function stateName(country, code) {
  if (!code) return "";
  return STATE_NAMES[`${country}:${code}`] || code;
}

function countryName(code) {
  if (!code) return "";
  return COUNTRY_NAMES[code] || code;
}

function placeLine(con) {
  if (con.online === "only" || con.country === "ONLINE") return "Online";
  const parts = [];
  if (con.city) parts.push(con.city);
  const state = stateName(con.country, con.state);
  if (state) parts.push(state);
  if (con.country && con.country !== "US") parts.push(countryName(con.country));
  return parts.join(", ") || "Location not listed";
}

function whenLine(con) {
  if (parseISODate(con.starts)) {
    if (parseISODate(con.ends)) return formatRange(con.starts, con.ends);
    return formatFull(con.starts);
  }
  if (con.expected) return `Usually ${con.expected}`;
  return "Dates not announced";
}

function whereLine(con) {
  const place = placeLine(con);
  if (!con.region || con.region === "Online" || place === "Online") return place;
  if (con.region === countryName(con.country)) return place;
  return `${place} · ${con.region}`;
}

function formatChip(con) {
  if (con.online === "only") return "Online only";
  if (con.online === "also") return "In person and online";
  return "In person";
}

function stillUpcoming(con, today) {
  if (parseISODate(con.ends)) return con.ends >= today;
  if (parseISODate(con.starts)) return con.starts >= today;
  return true;
}

function extLink(url, label) {
  const href = safeUrl(url);
  if (!href) return "";
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}<span class="arrow" aria-hidden="true">↗</span></a>`;
}

function payAnchor(label) {
  const live = isHttp(PAYMENT_LINK);
  const href = live ? safeUrl(PAYMENT_LINK) : (PAYMENT_LINK || "#");
  const extra = live ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a class="btn btn-gold js-pay" href="${esc(href)}"${extra}>${esc(label)}</a>`;
}

function uniqueSlugs(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const slug = String(value || "").trim();
    if (!/^[a-z0-9-]+$/.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

function loadStored() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? uniqueSlugs(parsed) : [];
  } catch {
    return [];
  }
}

function writeStored(slugs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs));
  } catch {
    /* storage can be blocked */
  }
}

function samePlan(a, b) {
  if (a.length !== b.length) return false;
  const right = new Set(b);
  return a.every((slug) => right.has(slug));
}

function planFromLocation() {
  const raw = new URLSearchParams(location.search).get("plan");
  if (!raw) return [];
  return uniqueSlugs(raw.split(",").map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return "";
    }
  }));
}

function currentPlanUrl() {
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.delete("plan");
  const base = url.toString();
  if (!saved.length) return base;
  const joiner = base.includes("?") ? "&" : "?";
  return `${base}${joiner}plan=${saved.map((slug) => encodeURIComponent(slug)).join(",")}`;
}

function setShareStatus(message) {
  document.getElementById("share-status").textContent = message;
}

function deadlineKey(deadline) {
  return `${deadline.con_id}|${deadline.type}|${deadline.date}`;
}

function deadlinesFor(slug) {
  return deadlines
    .filter((deadline) => deadline.con_id === slug)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
}

function buildConEvent(con) {
  if (!parseISODate(con.starts)) return null;
  const endInclusive = parseISODate(con.ends) && con.ends >= con.starts ? con.ends : con.starts;
  const end = addDays(endInclusive, 1);
  if (!end) return null;
  const place = placeLine(con);
  const site = safeUrl(con.official_site) || safeUrl(con.url);
  const description = [
    place !== "Location not listed" ? place : "",
    site,
    "Confirm the dates on the convention's site.",
  ].filter(Boolean).join("\n");
  return {
    uid: `lanternlist-${fileSlug(con.slug)}@lanternlist.local`,
    summary: con.title || con.name || con.slug,
    start: con.starts,
    end,
    description,
    location: place === "Location not listed" ? "" : place,
    url: site,
  };
}

function buildDeadlineEvent(deadline) {
  const end = addDays(deadline.date, 1);
  if (!end) return null;
  const con = consBySlug.get(deadline.con_id);
  const title = con ? (con.title || con.name) : deadline.con_id;
  return {
    uid: `lanternlist-${fileSlug(deadline.con_id)}-${fileSlug(deadline.type)}-${deadline.date}@lanternlist.local`,
    summary: `${title}: ${deadline.label}`,
    start: deadline.date,
    end,
    description: `${deadline.label}. Source: ${deadline.source_url}. Confirm this date on the convention's site.`,
    url: deadline.source_url,
  };
}

function planEvents() {
  const events = [];
  for (const slug of saved) {
    const con = consBySlug.get(slug);
    if (!con) continue;
    const conEvent = buildConEvent(con);
    if (conEvent) events.push(conEvent);
    for (const deadline of deadlinesFor(slug)) {
      const event = buildDeadlineEvent(deadline);
      if (event) events.push(event);
    }
  }
  return events;
}

function downloadIcs(filename, events) {
  if (!events.length) return;
  const blob = new Blob([buildCalendar(events)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function countdownHTML(iso) {
  const when = parseISODate(iso);
  if (!when) return "";
  const days = daysBetween(todayDate(), when);
  const parts = countdownParts(days);
  const word = parts.word ? " word" : "";
  const unit = parts.unit ? `<span class="unit">${esc(parts.unit)}</span>` : "";
  return `<p class="countdown ${urgency(days)}" aria-label="${esc(countdownPhrase(days))}"><span class="num${word}">${esc(parts.num)}</span>${unit}</p>`;
}

function saveButton(slug) {
  return `<button type="button" class="btn btn-line" data-save="${esc(slug)}" aria-pressed="false"><span class="save-label">Save</span></button>`;
}

function deadlineCard(deadline) {
  const con = consBySlug.get(deadline.con_id);
  const title = con ? (con.title || con.name) : deadline.con_id;
  const typeLabel = TYPE_LABELS[deadline.type] || "Deadline";
  const typeClass = /^[a-z0-9_-]+$/.test(deadline.type) ? deadline.type : "other";
  const checked = deadline.verified
    ? '<li class="chip ok">Checked</li>'
    : '<li class="chip warn">Not checked</li>';
  const heading = con
    ? `<a href="#con-${esc(deadline.con_id)}" data-show-con="${esc(deadline.con_id)}">${esc(title)}</a>`
    : esc(title);
  const level = urgency(daysBetween(todayDate(), parseISODate(deadline.date)));
  return `<article class="card deadline ${level}">
    <div>
      <ul class="chips"><li class="chip type-${typeClass}">${esc(typeLabel)}</li>${checked}</ul>
      <h3>${heading}</h3>
      <p class="deadline-label">${esc(deadline.label)}</p>
      <p class="when"><time datetime="${esc(deadline.date)}">${esc(formatFull(deadline.date))}</time></p>
      <div class="links">${extLink(deadline.source_url, "Check source")}</div>
      <div class="card-actions">
        <button type="button" class="btn btn-pine" data-ics-deadline="${esc(deadlineKey(deadline))}">Add to calendar</button>
        ${con ? saveButton(deadline.con_id) : ""}
      </div>
    </div>
    ${countdownHTML(deadline.date)}
  </article>`;
}

function miniDeadlines(con) {
  const rows = deadlinesFor(con.slug);
  if (!rows.length) return "";
  const items = rows.map((deadline) => `<li class="mini-deadline">
    <p><time datetime="${esc(deadline.date)}">${esc(formatFull(deadline.date))}</time> · ${esc(deadline.label)}</p>
    <div class="links">
      <button type="button" data-ics-deadline="${esc(deadlineKey(deadline))}">Add to calendar</button>
      ${extLink(deadline.source_url, "Check source")}
    </div>
  </li>`).join("");
  return `<ul class="mini-deadlines">${items}</ul>`;
}

function cardHTML(con, featured) {
  const site = safeUrl(con.official_site);
  const title = esc(con.title || con.name || con.slug);
  const heading = site
    ? `<a href="${esc(site)}" target="_blank" rel="noopener noreferrer">${title}</a>`
    : title;
  const games = (Array.isArray(con.games_included) ? con.games_included : [])
    .map((id) => GAME_LABELS[id] || id);
  const chips = [
    `<li class="chip">${esc(formatChip(con))}</li>`,
    `<li class="chip">${esc(STATUS_LABELS[con.status] || "Dates unconfirmed")}</li>`,
    ...games.map((label) => `<li class="chip">${esc(label)}</li>`),
  ].join("");
  const links = [
    extLink(con.official_site, "Con site"),
    extLink(con.tickets_url, "Badges"),
    extLink(con.hotel_url, "Hotel"),
    extLink(con.schedule_url, "Schedule"),
    extLink(con.run_a_game_url, "Run a game"),
    extLink(con.url, "Basecon listing"),
  ].filter(Boolean).join("");
  const calendar = parseISODate(con.starts)
    ? `<button type="button" class="btn btn-pine" data-ics-con="${esc(con.slug)}">Add to calendar</button>`
    : `<button type="button" class="btn btn-line" disabled>Dates not announced</button>`;
  const checked = parseISODate(con.last_checked)
    ? `<p class="fine">Listing checked ${esc(formatFull(con.last_checked))}</p>`
    : "";
  const kicker = featured ? '<p class="kicker">Featured</p>' : "";
  return `<article class="card${featured ? " card-featured span-all" : ""}" id="con-${esc(con.slug)}">
    ${kicker}
    <h3>${heading}</h3>
    <p class="when">${esc(whenLine(con))}</p>
    <p class="where">${esc(whereLine(con))}</p>
    <ul class="chips">${chips}</ul>
    ${links ? `<div class="links">${links}</div>` : ""}
    ${miniDeadlines(con)}
    <div class="card-actions">
      ${saveButton(con.slug)}
      ${calendar}
    </div>
    ${checked}
  </article>`;
}

function openSlotHTML() {
  return `<article class="card slot-open span-all">
    <div>
      <p class="kicker">Featured</p>
      <h3>This spot is open</h3>
      <p>Put your con or game at the top of the list. Paid placements are labeled Featured. This box is not a convention.</p>
    </div>
    ${payAnchor("Get this spot")}
  </article>`;
}

function savedCard(slug) {
  const con = consBySlug.get(slug);
  if (!con) {
    return `<article class="card">
      <h3>${esc(slug)}</h3>
      <p>This con isn't in the current list.</p>
      <div class="card-actions"><button type="button" class="btn btn-line" data-remove="${esc(slug)}">Remove</button></div>
    </article>`;
  }
  const calendar = parseISODate(con.starts)
    ? `<button type="button" class="btn btn-pine" data-ics-con="${esc(slug)}">Add to calendar</button>`
    : `<button type="button" class="btn btn-line" disabled>Dates not announced</button>`;
  return `<article class="card">
    <h3><a href="#con-${esc(slug)}" data-show-con="${esc(slug)}">${esc(con.title || con.name)}</a></h3>
    <p class="when">${esc(whenLine(con))}</p>
    <p class="where">${esc(placeLine(con))}</p>
    <div class="card-actions">
      ${calendar}
      <button type="button" class="btn btn-line" data-remove="${esc(slug)}">Remove</button>
    </div>
  </article>`;
}

function syncSaveButtons() {
  const chosen = new Set(saved);
  document.querySelectorAll("[data-save]").forEach((button) => {
    const on = chosen.has(button.dataset.save);
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.classList.toggle("is-on", on);
    const label = button.querySelector(".save-label");
    if (label) label.textContent = on ? "Saved" : "Save";
  });
  const count = String(saved.length);
  document.getElementById("saved-count").textContent = count;
  document.getElementById("stat-saved").textContent = count;
}

function renderStats() {
  document.getElementById("stat-cons").textContent = String(cons.length);
  document.getElementById("stat-deadlines").textContent = String(deadlines.length);
}

function renderDeadlines() {
  const today = todayDate();
  const dated = deadlines.filter((deadline) => parseISODate(deadline.date));
  const upcoming = dated
    .filter((deadline) => daysBetween(today, parseISODate(deadline.date)) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  const past = dated
    .filter((deadline) => daysBetween(today, parseISODate(deadline.date)) < 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  const upcomingHost = document.getElementById("deadline-upcoming");
  upcomingHost.innerHTML = upcoming.length
    ? upcoming.map(deadlineCard).join("")
    : '<p class="empty">No checked deadlines are coming up.</p>';
  const pastHeading = document.getElementById("opened-heading");
  const pastHost = document.getElementById("deadline-past");
  pastHeading.hidden = past.length === 0;
  pastHost.hidden = past.length === 0;
  pastHost.innerHTML = past.map(deadlineCard).join("");
}

function renderMyCons() {
  const banner = document.getElementById("plan-banner");
  const keep = document.getElementById("save-plan");
  banner.hidden = !viewingShared;
  keep.hidden = !viewingShared;
  document.getElementById("share").disabled = saved.length === 0;
  document.getElementById("download-plan").disabled = planEvents().length === 0;
  document.getElementById("plan-url").value = currentPlanUrl();
  const list = document.getElementById("my-list");
  list.innerHTML = saved.length
    ? saved.map(savedCard).join("")
    : '<div class="empty-plan"><p><strong>No cons saved yet.</strong></p><p>Save the ones you are going to. They stay on this device. Share makes a link your group can open.</p></div>';
  syncSaveButtons();
}

function monthLabel(value) {
  if (value === "__tba__") return "Dates not announced";
  const formatted = formatFull(`${value}-01`);
  return formatted.replace(" 1,", "");
}

function option(value, label) {
  const el = document.createElement("option");
  el.value = value;
  el.textContent = label;
  return el;
}

function replaceOptions(select, options, placeholder) {
  const current = select.value;
  const labels = options.map((item) => item.label);
  const dupes = new Set(labels.filter((label, index) => labels.indexOf(label) !== index));
  select.replaceChildren(option("", placeholder));
  for (const item of options) {
    const label = dupes.has(item.label) && item.hint ? `${item.label}, ${item.hint}` : item.label;
    select.append(option(item.value, label));
  }
  select.value = [...select.options].some((item) => item.value === current) ? current : "";
}

function fillMonthFilter() {
  const values = new Set();
  for (const con of cons) values.add(parseISODate(con.starts) ? con.starts.slice(0, 7) : "__tba__");
  const ordered = [...values].sort((a, b) => {
    if (a === "__tba__") return 1;
    if (b === "__tba__") return -1;
    return a.localeCompare(b);
  });
  replaceOptions(
    document.getElementById("month"),
    ordered.map((value) => ({ value, label: monthLabel(value) })),
    "All months",
  );
}

function placePool() {
  const country = document.getElementById("country").value;
  return cons.filter((con) => !country || con.country === country);
}

function fillCountryFilter() {
  const codes = [...new Set(cons.map((con) => con.country).filter(Boolean))];
  const rank = { US: 0, CA: 1, MX: 2, ONLINE: 8 };
  codes.sort((a, b) => (rank[a] ?? 5) - (rank[b] ?? 5) || countryName(a).localeCompare(countryName(b)));
  replaceOptions(
    document.getElementById("country"),
    codes.map((code) => ({ value: code, label: countryName(code) })),
    "All countries",
  );
}

function fillRegionFilter() {
  const regions = [...new Set(placePool().map((con) => con.region).filter(Boolean))];
  regions.sort((a, b) => {
    const ai = REGION_ORDER.indexOf(a);
    const bi = REGION_ORDER.indexOf(b);
    const av = ai === -1 ? REGION_ORDER.length : ai;
    const bv = bi === -1 ? REGION_ORDER.length : bi;
    if (av !== bv) return av - bv;
    return a.localeCompare(b);
  });
  replaceOptions(
    document.getElementById("region"),
    regions.map((region) => ({ value: region, label: region })),
    "All regions",
  );
}

function fillStateFilter() {
  const region = document.getElementById("region").value;
  const rows = placePool().filter((con) => con.state && (!region || con.region === region));
  const seen = new Set();
  const options = [];
  for (const con of rows) {
    const value = `${con.country || ""}:${con.state}`;
    if (seen.has(value)) continue;
    seen.add(value);
    options.push({
      value,
      label: stateName(con.country, con.state),
      hint: countryName(con.country),
    });
  }
  options.sort((a, b) => a.label.localeCompare(b.label) || a.hint.localeCompare(b.hint));
  replaceOptions(document.getElementById("state"), options, "All states and provinces");
}

function readFilters() {
  return {
    q: document.getElementById("q").value.trim().toLowerCase(),
    month: document.getElementById("month").value,
    country: document.getElementById("country").value,
    region: document.getElementById("region").value,
    state: document.getElementById("state").value,
    format: document.getElementById("format").value,
  };
}

function haystack(con) {
  return [
    con.title,
    con.name,
    con.city,
    con.state,
    stateName(con.country, con.state),
    con.region,
    countryName(con.country),
    con.slug,
  ].filter(Boolean).join(" ").toLowerCase();
}

function matches(con, filters) {
  if (filters.country && con.country !== filters.country) return false;
  if (filters.region && con.region !== filters.region) return false;
  if (filters.state && `${con.country || ""}:${con.state || ""}` !== filters.state) return false;
  if (filters.month) {
    const value = parseISODate(con.starts) ? con.starts.slice(0, 7) : "__tba__";
    if (value !== filters.month) return false;
  }
  if (filters.format === "online" && con.online !== "only") return false;
  if (filters.format === "hybrid" && con.online !== "also") return false;
  if (filters.format === "in-person" && (con.online === "only" || con.online === "also")) return false;
  if (filters.q) {
    const hay = haystack(con);
    const tokens = filters.q.split(/\s+/).filter(Boolean);
    if (!tokens.every((token) => hay.includes(token))) return false;
  }
  return true;
}

function renderCons() {
  const filters = readFilters();
  const active = Object.values(filters).some(Boolean);
  document.querySelector("[data-clear]").disabled = !active;
  const filtered = cons.filter((con) => matches(con, filters));
  const featuredSlugs = uniqueSlugs(FEATURED_SLUGS).filter((slug) => consBySlug.has(slug));
  const featuredSet = new Set(featuredSlugs);
  const featured = featuredSlugs
    .map((slug) => consBySlug.get(slug))
    .filter((con) => matches(con, filters));
  const rest = filtered.filter((con) => !featuredSet.has(con.slug));
  const parts = [];
  if (!featuredSlugs.length) parts.push(openSlotHTML());
  parts.push(...featured.map((con) => cardHTML(con, true)));
  parts.push(...rest.map((con) => cardHTML(con, false)));
  if (!filtered.length) {
    parts.push('<p class="empty">No conventions match. <button type="button" data-clear>Clear filters</button></p>');
  }
  document.getElementById("con-list").innerHTML = parts.join("");
  const noun = filtered.length === 1 ? "convention" : "conventions";
  document.getElementById("result-count").textContent = active
    ? `Showing ${filtered.length} of ${cons.length} ${noun}`
    : `${cons.length} ${noun}`;
  syncSaveButtons();
}

function clearFilters() {
  document.getElementById("q").value = "";
  document.getElementById("month").value = "";
  document.getElementById("country").value = "";
  document.getElementById("region").value = "";
  document.getElementById("state").value = "";
  document.getElementById("format").value = "";
  fillRegionFilter();
  fillStateFilter();
  renderCons();
}

function focusCon(slug) {
  let card = document.getElementById(`con-${slug}`);
  if (!card) {
    clearFilters();
    card = document.getElementById(`con-${slug}`);
  }
  if (!card) return;
  card.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "start" });
  card.classList.add("flash");
  window.setTimeout(() => card.classList.remove("flash"), 1800);
}

function commitSaves() {
  if (!viewingShared) writeStored(saved);
  if (viewingShared || new URL(location.href).searchParams.has("plan")) {
    history.replaceState(null, "", currentPlanUrl());
  }
  renderMyCons();
}

function toggleSave(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) return;
  saved = saved.includes(slug) ? saved.filter((item) => item !== slug) : [...saved, slug];
  commitSaves();
}

function restorePlan() {
  const stored = loadStored();
  const fromUrl = planFromLocation();
  if (fromUrl.length) {
    saved = fromUrl;
    if (!stored.length || samePlan(stored, fromUrl)) {
      writeStored(saved);
      viewingShared = false;
    } else {
      viewingShared = true;
    }
  } else {
    saved = stored;
    viewingShared = false;
  }
}

async function sharePlan() {
  if (!saved.length) return;
  const url = currentPlanUrl();
  history.replaceState(null, "", url);
  const input = document.getElementById("plan-url");
  input.value = url;
  input.focus();
  input.select();
  try {
    await navigator.clipboard.writeText(url);
    setShareStatus("Link copied. Anyone who opens it sees this plan.");
  } catch {
    setShareStatus("Copy the plan link and send it to your group.");
  }
}

function keepPlan() {
  viewingShared = false;
  writeStored(saved);
  renderMyCons();
  setShareStatus("Plan saved on this device.");
}

function setupMoney() {
  const payNote = document.getElementById("pay-note");
  if (isHttp(PAYMENT_LINK)) {
    payNote.hidden = true;
    document.querySelectorAll(".js-pay").forEach((link) => {
      link.href = safeUrl(PAYMENT_LINK);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });
  }
  const form = document.getElementById("contact-form");
  const note = document.getElementById("contact-note");
  const button = document.getElementById("contact-submit");
  if (validEmail(FORM_EMAIL)) {
    form.action = `https://formsubmit.co/${encodeURIComponent(FORM_EMAIL)}`;
    button.disabled = false;
    note.hidden = true;
    if (location.protocol === "http:" || location.protocol === "https:") {
      document.getElementById("contact-next").value = new URL("thanks.html", location.href).href;
    }
  }
}

function normalizeDeadlines(data) {
  const rows = Array.isArray(data) ? data : (data && data.deadlines) || [];
  const out = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const conId = String(row.con_id || "");
    if (!/^[a-z0-9-]+$/.test(conId) || !parseISODate(row.date)) continue;
    const source = safeUrl(row.source_url);
    if (!source) continue;
    out.push({
      con_id: conId,
      type: String(row.type || "deadline"),
      label: String(row.label || "Deadline"),
      date: row.date,
      source_url: source,
      verified: row.verified === true,
    });
  }
  return out;
}

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return response.json();
}

function showLoadError() {
  const el = document.getElementById("load-error");
  el.hidden = false;
  el.textContent = "The convention list did not load. From this folder, run python3 -m http.server and open the site in a browser. Opening the HTML file directly blocks the data file.";
}

function bind() {
  document.body.addEventListener("click", (event) => {
    const show = event.target.closest("[data-show-con]");
    if (show) {
      event.preventDefault();
      focusCon(show.dataset.showCon);
      return;
    }
    const save = event.target.closest("[data-save]");
    if (save) {
      toggleSave(save.dataset.save);
      return;
    }
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      saved = saved.filter((slug) => slug !== remove.dataset.remove);
      commitSaves();
      document.getElementById("my-cons-heading").focus();
      return;
    }
    const icsCon = event.target.closest("[data-ics-con]");
    if (icsCon) {
      const con = consBySlug.get(icsCon.dataset.icsCon);
      const eventItem = con && buildConEvent(con);
      if (eventItem) downloadIcs(`lanternlist-${fileSlug(con.slug)}.ics`, [eventItem]);
      return;
    }
    const icsDeadline = event.target.closest("[data-ics-deadline]");
    if (icsDeadline) {
      const deadline = deadlineByKey.get(icsDeadline.dataset.icsDeadline);
      const eventItem = deadline && buildDeadlineEvent(deadline);
      if (eventItem) {
        downloadIcs(`lanternlist-${fileSlug(deadline.con_id)}-${fileSlug(deadline.type)}.ics`, [eventItem]);
      }
      return;
    }
    if (event.target.closest("[data-clear]")) {
      clearFilters();
      return;
    }
    const pay = event.target.closest(".js-pay");
    if (pay && !isHttp(PAYMENT_LINK)) event.preventDefault();
  });

  document.getElementById("q").addEventListener("input", renderCons);
  document.getElementById("month").addEventListener("change", renderCons);
  document.getElementById("format").addEventListener("change", renderCons);
  document.getElementById("country").addEventListener("change", () => {
    fillRegionFilter();
    fillStateFilter();
    renderCons();
  });
  document.getElementById("region").addEventListener("change", () => {
    fillStateFilter();
    renderCons();
  });
  document.getElementById("state").addEventListener("change", renderCons);
  document.getElementById("share").addEventListener("click", () => {
    sharePlan();
  });
  document.getElementById("save-plan").addEventListener("click", keepPlan);
  document.getElementById("download-plan").addEventListener("click", () => {
    const events = planEvents();
    if (events.length) downloadIcs("lanternlist-plan.ics", events);
  });
}

async function main() {
  setupMoney();
  bind();
  try {
    const [consData, deadlineData] = await Promise.all([
      loadJson("data/cons.json"),
      loadJson("data/deadlines.json"),
    ]);
    const today = todayISO();
    cons = (consData.cons || [])
      .filter((con) => con && con.slug && stillUpcoming(con, today))
      .sort((a, b) => (a.starts || "9999-99-99").localeCompare(b.starts || "9999-99-99")
        || (a.title || "").localeCompare(b.title || ""));
    deadlines = normalizeDeadlines(deadlineData);
    consBySlug.clear();
    for (const con of cons) consBySlug.set(con.slug, con);
    deadlineByKey.clear();
    for (const deadline of deadlines) deadlineByKey.set(deadlineKey(deadline), deadline);
    restorePlan();
    fillMonthFilter();
    fillCountryFilter();
    fillRegionFilter();
    fillStateFilter();
    renderStats();
    renderDeadlines();
    renderMyCons();
    renderCons();
  } catch {
    showLoadError();
  }
}

main();
