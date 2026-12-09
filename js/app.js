import { FEATURED_SLUGS, FORM_EMAIL, PAYMENT_LINK } from "./config.js";
import {
  addDays,
  buildCalendar,
  countdownPhrase,
  daysBetween,
  fileSlug,
  formatFull,
  formatRange,
  parseISODate,
  todayDate,
  todayISO,
} from "./calendar.js";
import { cityLabel, milesBetween, nearestCity, norm, searchCities } from "./geo.js";
import { checksFrom, decodeParty, emptyChecks, partyHash } from "./party.js";

const STORAGE_KEY = "lanternlist.savedCons";
const REMINDERS = [7, 1];

const KEY_DATES = [
  ["badge_registration", "Badge sales open"],
  ["early_bird_ends", "Early-bird price ends"],
  ["hotel_open", "Hotel block opens"],
  ["hotel_close", "Hotel block closes"],
  ["gm_submission", "GM or event submission opens"],
  ["gm_submission_close", "GM or event submission closes"],
  ["event_registration", "Event registration opens"],
];

let cons = [];
let deadlines = [];
let badges = [];
let hotels = [];
let cities = [];
let origin = null;
let radius = "any";
let saved = [];
let menuMatches = [];
let menuIndex = -1;
let sharedVisit = false;
const consBySlug = new Map();
const pointByKey = new Map();

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function safeUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch { /* ignore */ }
  return "";
}

function isHttp(url) {
  return safeUrl(url) !== "";
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || "");
}

function planNumber(value, fallback) {
  const number = value === "" || value == null || typeof value === "boolean" ? NaN : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function money(amount) {
  return (Number.isFinite(amount) ? amount : 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function prefersReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function conCityName(con) {
  let city = con.city || "";
  if (/^departs\s+/i.test(city)) city = city.replace(/^departs\s+/i, "");
  if (/^portland area$/i.test(city)) city = "Portland";
  return city;
}

function pointFor(con) {
  if (!con.state || !con.city) return null;
  return pointByKey.get(`${norm(conCityName(con))}|${con.state}|${con.country}`) || null;
}

function distanceTo(con) {
  if (!origin) return null;
  const point = pointFor(con);
  if (!point) return null;
  return milesBetween(origin, point);
}

function placeLine(con) {
  if (con.online === "only" || con.country === "ONLINE") return "Online";
  const bits = [con.city, con.state].filter(Boolean);
  if (con.country && con.country !== "US") bits.push(con.country === "CA" ? "Canada" : con.country);
  return bits.join(", ") || "Location not listed";
}

function whenLine(con) {
  if (parseISODate(con.starts)) {
    const text = parseISODate(con.ends) ? formatRange(con.starts, con.ends) : formatFull(con.starts);
    return con.status === "listed" || con.status === "conflict" ? `${text} (not confirmed)` : text;
  }
  if (con.expected) return `Usually ${con.expected}`;
  return "Dates not announced";
}

function daysAway(con) {
  if (!parseISODate(con.starts)) return null;
  return daysBetween(todayDate(), parseISODate(con.starts));
}

function nightsFor(con) {
  if (parseISODate(con.starts) && parseISODate(con.ends) && con.ends >= con.starts) {
    return daysBetween(parseISODate(con.starts), parseISODate(con.ends));
  }
  return 2;
}

function datedDeadlines() {
  return deadlines.filter((row) => row.verified === true && row.source_url && parseISODate(row.date));
}

function deadlinesFor(slug) {
  return deadlines
    .filter((row) => row.con_id === slug)
    .slice()
    .sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
}

function badgeFor(slug) {
  return badges.find((row) => row.con_id === slug) || null;
}

function hotelFor(slug) {
  return hotels.find((row) => row.con_id === slug) || null;
}

function mapUrl(con) {
  const point = pointFor(con);
  const query = point ? `${point.lat},${point.lon}` : placeLine(con);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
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

function writeStored() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* private mode */ }
}

function buildConEvent(con, withAlarms) {
  if (!parseISODate(con.starts)) return null;
  const endInclusive = parseISODate(con.ends) && con.ends >= con.starts ? con.ends : con.starts;
  const end = addDays(endInclusive, 1);
  if (!end) return null;
  const site = safeUrl(con.official_site) || safeUrl(con.url);
  return {
    uid: `lanternlist-${fileSlug(con.slug)}@lanternlist.local`,
    summary: con.title || con.name || con.slug,
    start: con.starts,
    end,
    description: [placeLine(con), site, "Confirm the dates on the convention's site."].filter(Boolean).join("\n"),
    location: placeLine(con) === "Location not listed" ? "" : placeLine(con),
    url: site,
    alarms: withAlarms ? REMINDERS : [],
  };
}

function buildDeadlineEvent(row, withAlarms) {
  if (!parseISODate(row.date)) return null;
  const end = addDays(row.date, 1);
  const con = consBySlug.get(row.con_id);
  const title = con ? (con.title || con.name) : row.con_id;
  return {
    uid: `lanternlist-${fileSlug(row.con_id)}-${fileSlug(row.type)}-${row.date}@lanternlist.local`,
    summary: `${title}: ${row.label}`,
    start: row.date,
    end,
    description: `${row.label}. Source: ${row.source_url}. Confirm this date on the convention's site.`,
    url: row.source_url,
    alarms: withAlarms ? REMINDERS : [],
  };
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

function numberValue(id, fallback) {
  const raw = document.getElementById(id).value;
  if (raw === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function currentMiles(con) {
  return distanceTo(con);
}

function readCost(con) {
  const party = Math.max(1, Math.floor(numberValue("party-size", 1)));
  const badge = Math.max(0, numberValue("badge-price", 0));
  const nights = Math.max(0, Math.round(numberValue("nights", 0)));
  const hotel = Math.max(0, numberValue("hotel-rate", 0));
  const food = Math.max(0, numberValue("food", 0));
  const mpg = Math.max(1, numberValue("mpg", 25));
  const gasPrice = Math.max(0, numberValue("gas-price", 0));
  const oneWay = currentMiles(con);
  const days = nights + 1;
  const gasTotal = oneWay == null ? null : ((oneWay * 2) / mpg) * gasPrice;
  const hotelShare = (nights * hotel) / party;
  const gasShare = gasTotal == null ? null : gasTotal / party;
  const foodEach = food * days;
  const total = badge + hotelShare + (gasShare || 0) + foodEach;
  return { party, badge, nights, days, hotelShare, gasShare, gasTotal, foodEach, total, oneWay };
}

function readChecks() {
  return {
    badges: document.getElementById("check-badges").checked,
    hotel: document.getElementById("check-hotel").checked,
    events: document.getElementById("check-events").checked,
    gas: document.getElementById("check-gas").checked,
  };
}

function planFromForm(con) {
  const cost = readCost(con);
  const plan = {
    con: con.slug,
    party: cost.party,
    badge: numberValue("badge-price", 0),
    nights: numberValue("nights", 0),
    hotel: numberValue("hotel-rate", 0),
    food: numberValue("food", 0),
    mpg: numberValue("mpg", 25),
    gas: numberValue("gas-price", 3.5),
    checks: readChecks(),
  };
  if (origin) {
    plan.label = cityLabel(origin);
    // A GPS fix is rounded to about 7 miles so a shared link never shows an exact spot.
    plan.lat = origin.gps ? Math.round(origin.lat * 10) / 10 : origin.lat;
    plan.lon = origin.gps ? Math.round(origin.lon * 10) / 10 : origin.lon;
  }
  return plan;
}

function paintCost(con) {
  const cost = readCost(con);
  const lines = [
    `Badge ${money(cost.badge)}`,
    `Hotel share ${money(cost.hotelShare)} (${cost.nights} nights ÷ ${cost.party})`,
    cost.gasShare == null
      ? "Gas share — pick a city on the home page"
      : `Gas share ${money(cost.gasShare)} (${Math.round(cost.oneWay)} miles one way, round trip ÷ ${cost.party})`,
    `Food ${money(cost.foodEach)} (${money(Math.max(0, numberValue("food", 0)))} × ${cost.days} days)`,
  ];
  document.getElementById("cost-lines").textContent = lines.join("\n");
  document.getElementById("cost-total").textContent = money(cost.total);
}

function syncPartyHash(con) {
  if (!location.hash.startsWith("#party=")) return;
  const next = partyHash(planFromForm(con));
  if (location.hash !== next) history.replaceState(null, "", next);
  const link = document.getElementById("party-link");
  if (link) link.value = new URL(next, location.href).href;
}

function openSlot() {
  return `<article class="card slot-open span-all">
    <div>
      <p class="kicker">Featured</p>
      <h3>This spot is open</h3>
      <p>For cons, publishers, and DMs. Paid placements are labeled Featured. This box is not a convention.</p>
    </div>
    ${payAnchor("Get this spot")}
  </article>`;
}

function homeCard(con) {
  const away = daysAway(con);
  const miles = distanceTo(con);
  const next = datedDeadlines().find((row) => row.con_id === con.slug && daysBetween(todayDate(), parseISODate(row.date)) >= 0);
  const milesText = miles == null ? "" : `${Math.round(miles)} miles away`;
  const when = away == null ? whenLine(con) : `${whenLine(con)} · ${countdownPhrase(away)}`;
  return `<article class="card">
    <h3><a href="#con/${esc(con.slug)}">${esc(con.title || con.name)}</a></h3>
    <p class="when">${esc(when)}</p>
    <p class="where">${esc(placeLine(con))}${milesText ? ` · ${esc(milesText)}` : ""}</p>
    ${next ? `<p class="fine">Next posted date: ${esc(formatFull(next.date))} · ${esc(next.label)}</p>` : `<p class="fine">No signup date posted yet.</p>`}
    <div class="card-actions">
      <a class="btn btn-pine" href="#con/${esc(con.slug)}">Trip details</a>
      <button type="button" class="btn btn-line ${saved.includes(con.slug) ? "is-on" : ""}" data-save="${esc(con.slug)}">${saved.includes(con.slug) ? "Saved" : "Save"}</button>
    </div>
  </article>`;
}

function visibleCons() {
  const q = norm(document.getElementById("q").value);
  return cons.filter((con) => {
    if (q && !norm(`${con.title} ${con.name} ${con.city}`).includes(q)) return false;
    if (!origin || radius === "any") return true;
    const miles = distanceTo(con);
    return miles != null && miles <= Number(radius);
  });
}

function renderHome() {
  document.getElementById("detail").hidden = true;
  document.getElementById("results").hidden = false;
  const list = visibleCons().slice().sort((a, b) => {
    if (origin) {
      const da = distanceTo(a);
      const db = distanceTo(b);
      if (da == null && db == null) return (a.starts || "9999").localeCompare(b.starts || "9999");
      if (da == null) return 1;
      if (db == null) return -1;
      if (da !== db) return da - db;
    }
    return (a.starts || "9999").localeCompare(b.starts || "9999") || (a.title || "").localeCompare(b.title || "");
  });
  const featuredSlugs = uniqueSlugs(FEATURED_SLUGS).filter((slug) => consBySlug.has(slug));
  const featuredSet = new Set(featuredSlugs);
  const parts = [];
  if (!featuredSlugs.length) parts.push(openSlot());
  for (const slug of featuredSlugs) {
    const con = consBySlug.get(slug);
    if (list.includes(con)) parts.push(homeCard(con).replace('class="card"', 'class="card card-featured span-all"').replace("<h3>", '<p class="kicker">Featured</p><h3>'));
  }
  for (const con of list) {
    if (!featuredSet.has(con.slug)) parts.push(homeCard(con));
  }
  if (!list.length) {
    const searching = norm(document.getElementById("q").value) !== "";
    parts.push(searching && (!origin || radius === "any")
      ? '<p class="empty">No con matches that name. Try fewer letters.</p>'
      : '<p class="empty">No cons match. Try Anywhere, a longer distance, or a shorter name.</p>');
  }
  document.getElementById("con-list").innerHTML = parts.join("");
  const noun = list.length === 1 ? "con" : "cons";
  const where = origin ? ` near ${cityLabel(origin).replace(/^near /i, "")}` : "";
  const range = origin && radius !== "any" ? ` within ${radius} miles` : "";
  document.getElementById("result-count").textContent = `${list.length} ${noun}${where}${range}`;
  document.getElementById("stat-cons").textContent = String(cons.length);
  document.getElementById("stat-deadlines").textContent = String(datedDeadlines().length);
  paintSaved();
}

function paintSaved() {
  document.getElementById("stat-saved").textContent = String(saved.length);
  document.getElementById("saved-count").textContent = String(saved.length);
  const savedHost = document.getElementById("saved-list");
  savedHost.innerHTML = saved.length
    ? saved.map((slug) => {
      const con = consBySlug.get(slug);
      const title = con ? con.title || con.name : slug;
      return `<a class="text-chip" href="#con/${esc(slug)}">${esc(title)}</a>`;
    }).join("")
    : '<p class="fine">Save a con and it stays on this device.</p>';
}

function dateRow(row) {
  if (!parseISODate(row.date)) {
    return `<li class="date-row">
      <p><strong>${esc(row.label)}</strong></p>
      <p>${esc(row.announced || "Not announced yet")}</p>
      <div class="links">${extLink(row.source_url, "Source")}</div>
    </li>`;
  }
  const days = daysBetween(todayDate(), parseISODate(row.date));
  const remind = days >= 0
    ? `<button type="button" data-remind="${esc(`${row.con_id}|${row.type}|${row.date}`)}">Add reminders</button>`
    : "";
  return `<li class="date-row">
    <p><strong>${esc(row.label)}</strong></p>
    <p><time datetime="${esc(row.date)}">${esc(formatFull(row.date))}</time> · ${esc(countdownPhrase(days))}</p>
    <div class="links">
      ${extLink(row.source_url, "Source")}
      ${remind}
    </div>
  </li>`;
}

function renderDetail(slug, plan) {
  const con = consBySlug.get(slug);
  paintSaved();
  const host = document.getElementById("detail");
  if (!con) {
    host.hidden = false;
    document.getElementById("results").hidden = true;
    host.innerHTML = `<div class="wrap"><p>That con is not in the current list.</p><a class="btn btn-line" href="#find">Back</a></div>`;
    return;
  }
  const rows = deadlinesFor(slug);
  const byType = new Map();
  for (const row of rows) {
    if (!byType.has(row.type)) byType.set(row.type, []);
    byType.get(row.type).push(row);
  }
  const keyHtml = KEY_DATES.map(([type, title]) => {
    const found = byType.get(type) || [];
    const body = found.length
      ? `<ul class="date-list">${found.map(dateRow).join("")}</ul>`
      : '<p class="not-yet">Not announced yet</p>';
    return `<section class="key-date"><h3>${esc(title)}</h3>${body}</section>`;
  }).join("");
  const extras = rows.filter((row) => !KEY_DATES.some(([type]) => type === row.type));
  const extraHtml = extras.length
    ? `<section class="key-date"><h3>Also posted</h3><ul class="date-list">${extras.map(dateRow).join("")}</ul></section>`
    : "";
  const badge = badgeFor(slug);
  const hotel = hotelFor(slug);
  const away = daysAway(con);
  const miles = distanceTo(con);
  const checks = plan ? checksFrom(plan) : emptyChecks();
  const party = plan && planNumber(plan.party, 0) > 0 ? planNumber(plan.party, 4) : 4;
  const badgePrice = planNumber(plan && plan.badge, badge ? badge.price : "");
  const nights = planNumber(plan && plan.nights, nightsFor(con));
  const hotelRate = planNumber(plan && plan.hotel, hotel ? hotel.rate : "");
  const food = planNumber(plan && plan.food, 40);
  const mpg = planNumber(plan && plan.mpg, 25);
  const gas = planNumber(plan && plan.gas, 3.5);
  host.hidden = false;
  document.getElementById("results").hidden = true;
  host.innerHTML = `<div class="wrap">
    <p><a class="back" href="#find">Back to cons</a></p>
    <p id="party-banner" class="banner"${sharedVisit ? "" : " hidden"}>This is a shared plan. Checking a box updates the link in this browser. It does not change anyone else's copy.</p>
    <h2>${esc(con.title || con.name)}</h2>
    <p class="when">${esc(whenLine(con))}${away == null ? "" : ` · ${esc(countdownPhrase(away))}`}</p>
    <p class="where">${esc(placeLine(con))}${miles == null ? "" : ` · ${Math.round(miles)} miles away`}</p>
    <div class="links">
      ${extLink(con.official_site, "Con site")}
      ${extLink(mapUrl(con), "Map")}
      ${extLink(con.tickets_url, "Badges")}
      ${extLink(con.hotel_url, "Hotel")}
      ${extLink(con.run_a_game_url, "Run a game")}
    </div>
    <div class="card-actions">
      <button type="button" class="btn btn-pine" id="remind-all">Add reminders to my calendar</button>
      <button type="button" class="btn btn-line ${saved.includes(slug) ? "is-on" : ""}" data-save="${esc(slug)}">${saved.includes(slug) ? "Saved" : "Save"}</button>
    </div>
    <p id="remind-status" class="status" role="status"></p>
    <h3 class="section-label">Key dates</h3>
    <p class="lede">A date appears here only when the con's site states it. Anything else stays blank.</p>
    ${keyHtml}
    ${extraHtml}
    <h3 class="section-label">Trip cost</h3>
    <p class="fine">${badge ? `Badge price filled in from the site: ${esc(badge.label)}.` : "Type a badge price. None is posted for this con."} ${hotel ? `Hotel rate filled in from the site: ${esc(hotel.label)}.` : ""} Food, gas mileage, and the gas price are your estimates.</p>
    <div class="cost-grid">
      <label><span>Badge, each person ($)</span><input id="badge-price" type="number" min="0" step="1" inputmode="decimal" value="${esc(badgePrice)}"></label>
      <label><span>Nights</span><input id="nights" type="number" min="0" step="1" inputmode="numeric" value="${esc(nights)}"></label>
      <label><span>Hotel per night ($)</span><input id="hotel-rate" type="number" min="0" step="1" inputmode="decimal" value="${esc(hotelRate)}"></label>
      <label><span>Party size</span><input id="party-size" type="number" min="1" step="1" inputmode="numeric" value="${esc(party)}"></label>
      <label><span>Food per person per day ($)</span><input id="food" type="number" min="0" step="1" inputmode="decimal" value="${esc(food)}"></label>
      <label><span>Car miles per gallon</span><input id="mpg" type="number" min="1" step="1" inputmode="decimal" value="${esc(mpg)}"></label>
      <label><span>Gas price per gallon ($)</span><input id="gas-price" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(gas)}"></label>
    </div>
    <div class="cost-result">
      <p class="cost-kicker">Per person</p>
      <p id="cost-total" class="cost-total">$0</p>
      <p id="cost-lines" class="fine"></p>
    </div>
    <h3 class="section-label">Plan with my group</h3>
    <ul class="checks">
      <li><label><input id="check-badges" type="checkbox"${checks.badges ? " checked" : ""}> Badges bought</label></li>
      <li><label><input id="check-hotel" type="checkbox"${checks.hotel ? " checked" : ""}> Hotel booked</label></li>
      <li><label><input id="check-events" type="checkbox"${checks.events ? " checked" : ""}> Events picked</label></li>
      <li><label><input id="check-gas" type="checkbox"${checks.gas ? " checked" : ""}> Gas or carpool set</label></li>
    </ul>
    <div class="card-actions">
      <button type="button" class="btn btn-gold" id="make-plan">Plan with my group</button>
      <button type="button" class="btn btn-line" id="own-plan">Make your own plan</button>
    </div>
    <label class="party-link"><span>Plan link</span><input id="party-link" type="text" readonly spellcheck="false"></label>
    <p id="party-status" class="status" role="status"></p>
  </div>`;
  paintCost(con);
  const link = document.getElementById("party-link");
  link.value = location.hash.startsWith("#party=") ? new URL(location.hash, location.href).href : "";
  host.querySelectorAll("#badge-price, #nights, #hotel-rate, #party-size, #food, #mpg, #gas-price").forEach((input) => {
    input.addEventListener("input", () => {
      paintCost(con);
      syncPartyHash(con);
    });
  });
  host.querySelectorAll(".checks input").forEach((input) => {
    input.addEventListener("change", () => syncPartyHash(con));
  });
  document.getElementById("make-plan").addEventListener("click", async () => {
    sharedVisit = false;
    document.getElementById("party-banner").hidden = true;
    const hash = partyHash(planFromForm(con));
    history.replaceState(null, "", hash);
    const url = new URL(hash, location.href).href;
    link.value = url;
    link.focus();
    link.select();
    try {
      await navigator.clipboard.writeText(url);
      document.getElementById("party-status").textContent = "Link copied. Your group sees this con, these costs, and this checklist.";
    } catch {
      document.getElementById("party-status").textContent = "Copy the plan link and send it to your group.";
    }
  });
  document.getElementById("own-plan").addEventListener("click", () => {
    sharedVisit = false;
    document.getElementById("party-banner").hidden = true;
    for (const id of ["check-badges", "check-hotel", "check-events", "check-gas"]) {
      document.getElementById(id).checked = false;
    }
    const hash = partyHash(planFromForm(con));
    history.replaceState(null, "", hash);
    link.value = new URL(hash, location.href).href;
    document.getElementById("party-status").textContent = "This is your own copy. Change the numbers, then share the new link.";
  });
  document.getElementById("remind-all").addEventListener("click", () => {
    const events = [];
    const conEvent = buildConEvent(con, true);
    if (conEvent) events.push(conEvent);
    for (const row of deadlinesFor(slug)) {
      if (!parseISODate(row.date) || daysBetween(todayDate(), parseISODate(row.date)) < 0) continue;
      const event = buildDeadlineEvent(row, true);
      if (event) events.push(event);
    }
    const status = document.getElementById("remind-status");
    if (!events.length) {
      status.textContent = "No dates to add yet. Nothing has been announced for this con.";
      return;
    }
    downloadIcs(`lanternlist-${fileSlug(slug)}-reminders.ics`, events);
    status.textContent = `Calendar file saved with ${events.length} ${events.length === 1 ? "date" : "dates"}. Open it to add them.`;
  });
  if (prefersReduced()) host.scrollIntoView();
  else host.scrollIntoView({ behavior: "smooth" });
}

function closeMenu() {
  const menu = document.getElementById("city-menu");
  menu.hidden = true;
  menu.innerHTML = "";
  document.getElementById("city").setAttribute("aria-expanded", "false");
  document.getElementById("city").removeAttribute("aria-activedescendant");
  menuIndex = -1;
  menuMatches = [];
}

function openMenu(matches) {
  const menu = document.getElementById("city-menu");
  const input = document.getElementById("city");
  menuMatches = matches;
  menuIndex = matches.length ? 0 : -1;
  menu.innerHTML = "";
  matches.forEach((city, index) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.id = `city-opt-${index}`;
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", index === 0 ? "true" : "false");
    button.textContent = `${city.n}, ${city.a}`;
    button.addEventListener("click", () => chooseCity(city));
    li.append(button);
    menu.append(li);
  });
  menu.hidden = matches.length === 0;
  input.setAttribute("aria-expanded", matches.length ? "true" : "false");
  if (matches.length) input.setAttribute("aria-activedescendant", "city-opt-0");
}

function moveMenu(step) {
  if (!menuMatches.length) return;
  menuIndex = (menuIndex + step + menuMatches.length) % menuMatches.length;
  const menu = document.getElementById("city-menu");
  menu.querySelectorAll("[role=option]").forEach((button, index) => {
    button.setAttribute("aria-selected", index === menuIndex ? "true" : "false");
  });
  const active = document.getElementById(`city-opt-${menuIndex}`);
  document.getElementById("city").setAttribute("aria-activedescendant", active.id);
  active.scrollIntoView({ block: "nearest" });
}

function showResults() {
  const results = document.getElementById("results");
  if (prefersReduced()) results.scrollIntoView();
  else results.scrollIntoView({ behavior: "smooth" });
}

function chooseCity(city) {
  origin = { ...city, label: `${city.n}, ${city.a}` };
  const input = document.getElementById("city");
  input.value = origin.label;
  closeMenu();
  document.getElementById("place-status").textContent = `Sorting cons by distance from ${origin.label}.`;
  if (location.hash) history.pushState(null, "", `${location.pathname}${location.search}`);
  renderHome();
  showResults();
}

function route() {
  const hash = location.hash;
  if (hash.startsWith("#party=")) {
    let token = hash.slice("#party=".length);
    try { token = decodeURIComponent(token); } catch { /* a broken link falls back to the list */ }
    const plan = decodeParty(token);
    if (plan && consBySlug.has(plan.con)) {
      const lat = planNumber(plan.lat, null);
      const lon = planNumber(plan.lon, null);
      if (lat != null && lon != null) {
        const label = typeof plan.label === "string" && plan.label ? plan.label : "Shared starting point";
        origin = { lat, lon, label, n: label, a: "" };
        document.getElementById("city").value = label;
      }
      sharedVisit = true;
      renderDetail(plan.con, plan);
      return;
    }
  }
  const match = /^#con\/([a-z0-9-]+)$/.exec(hash);
  if (match && consBySlug.has(match[1])) {
    sharedVisit = false;
    renderDetail(match[1], null);
    return;
  }
  sharedVisit = false;
  renderHome();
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
  form.addEventListener("submit", (event) => {
    if (!validEmail(FORM_EMAIL)) event.preventDefault();
  });
  if (validEmail(FORM_EMAIL)) {
    form.action = `https://formsubmit.co/${encodeURIComponent(FORM_EMAIL)}`;
    document.getElementById("contact-submit").disabled = false;
    document.getElementById("contact-note").hidden = true;
    if (location.protocol === "http:" || location.protocol === "https:") {
      document.getElementById("contact-next").value = new URL("thanks.html", location.href).href;
    }
  }
}

function reminderRow(key) {
  return deadlines.find((row) => `${row.con_id}|${row.type}|${row.date}` === key);
}

function bind() {
  const input = document.getElementById("city");
  input.addEventListener("input", () => {
    const hadOrigin = origin !== null;
    origin = null;
    const status = document.getElementById("place-status");
    status.textContent = "";
    const matches = searchCities(cities, input.value);
    openMenu(matches);
    if (!matches.length && norm(input.value).length >= 2) {
      status.textContent = "No US or Canadian city matches that. Try the nearest bigger city.";
    }
    if (hadOrigin && document.getElementById("detail").hidden) renderHome();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const hidden = document.getElementById("city-menu").hidden;
      if (hidden) openMenu(searchCities(cities, input.value));
      else moveMenu(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveMenu(-1);
    } else if (event.key === "Enter" && menuIndex >= 0) {
      event.preventDefault();
      chooseCity(menuMatches[menuIndex]);
    } else if (event.key === "Escape") {
      closeMenu();
    }
  });
  input.addEventListener("focus", () => {
    if (input.value.trim().length >= 2) openMenu(searchCities(cities, input.value));
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".finder")) closeMenu();
  });
  document.getElementById("locate").addEventListener("click", () => {
    const status = document.getElementById("place-status");
    if (!navigator.geolocation) {
      status.textContent = "This browser cannot share a location.";
      return;
    }
    status.textContent = "Looking up your location…";
    navigator.geolocation.getCurrentPosition((position) => {
      const { latitude, longitude } = position.coords;
      const nearest = nearestCity(cities, latitude, longitude);
      origin = {
        lat: latitude,
        lon: longitude,
        n: nearest ? nearest.city.n : "Your location",
        a: nearest ? nearest.city.a : "",
        label: nearest ? `Near ${nearest.city.n}, ${nearest.city.a}` : "Your location",
        gps: true,
      };
      input.value = origin.label;
      closeMenu();
      status.textContent = nearest
        ? `Using your location, near ${nearest.city.n}, ${nearest.city.a}.`
        : "Using your location.";
      if (location.hash) history.pushState(null, "", `${location.pathname}${location.search}`);
      renderHome();
      showResults();
    }, () => {
      status.textContent = "Location permission was blocked. Type a city instead.";
    }, { enableHighAccuracy: false, timeout: 8000 });
  });
  document.getElementById("radius").addEventListener("click", (event) => {
    const button = event.target.closest("[data-radius]");
    if (!button) return;
    radius = button.dataset.radius;
    document.querySelectorAll("[data-radius]").forEach((item) => {
      item.setAttribute("aria-pressed", item === button ? "true" : "false");
    });
    if (!origin && radius !== "any") {
      document.getElementById("place-status").textContent = "Pick a city first, then the distance will filter the list.";
    }
    if (location.hash) history.pushState(null, "", `${location.pathname}${location.search}`);
    renderHome();
  });
  document.getElementById("q").addEventListener("input", renderHome);
  document.body.addEventListener("click", (event) => {
    const save = event.target.closest("[data-save]");
    if (save) {
      const slug = save.dataset.save;
      saved = saved.includes(slug) ? saved.filter((item) => item !== slug) : [...saved, slug];
      writeStored();
      if (document.getElementById("detail").hidden) {
        renderHome();
      } else {
        document.querySelectorAll("[data-save]").forEach((button) => {
          const on = saved.includes(button.dataset.save);
          button.textContent = on ? "Saved" : "Save";
          button.classList.toggle("is-on", on);
        });
        paintSaved();
      }
      return;
    }
    const remind = event.target.closest("[data-remind]");
    if (remind) {
      const row = reminderRow(remind.dataset.remind);
      const eventItem = row && buildDeadlineEvent(row, true);
      if (eventItem) downloadIcs(`lanternlist-${fileSlug(row.con_id)}-${fileSlug(row.type)}.ics`, [eventItem]);
      return;
    }
    const pay = event.target.closest(".js-pay");
    if (pay && !isHttp(PAYMENT_LINK)) {
      event.preventDefault();
      const note = document.getElementById("pay-note");
      note.hidden = false;
      note.scrollIntoView({ block: "center" });
    }
  });
  window.addEventListener("hashchange", route);
}

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return response.json();
}

async function main() {
  setupMoney();
  bind();
  try {
    const [consData, deadlineData, cityData] = await Promise.all([
      loadJson("data/cons.json"),
      loadJson("data/deadlines.json"),
      loadJson("data/cities.json"),
    ]);
    const today = todayISO();
    cons = (consData.cons || [])
      .filter((con) => con && con.slug && (!parseISODate(con.ends) || con.ends >= today) && (!con.starts || !parseISODate(con.starts) || con.starts >= today || (con.ends && con.ends >= today)))
      .sort((a, b) => (a.starts || "9999").localeCompare(b.starts || "9999"));
    deadlines = (deadlineData.deadlines || []).filter((row) => row && row.con_id && safeUrl(row.source_url) && row.verified === true);
    badges = deadlineData.badges || [];
    hotels = deadlineData.hotels || [];
    cities = cityData.cities || [];
    consBySlug.clear();
    for (const con of cons) consBySlug.set(con.slug, con);
    pointByKey.clear();
    for (const city of cities) {
      const key = `${norm(city.n)}|${city.a}|${city.c}`;
      if (!pointByKey.has(key)) pointByKey.set(key, city);
    }
    saved = loadStored();
    route();
  } catch {
    document.getElementById("load-error").hidden = false;
    document.getElementById("load-error").textContent = "The convention list did not load. From this folder, run python3 -m http.server and open the site in a browser.";
  }
}

main();
