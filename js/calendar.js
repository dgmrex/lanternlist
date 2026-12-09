/** Date helpers and .ics files. No network, no DOM. */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parseISODate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function toISODate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function todayDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function todayISO() {
  return toISODate(todayDate());
}

export function addDays(iso, days) {
  const date = parseISODate(iso);
  if (!date) return null;
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** Whole days from `from` until `to`. Both are local calendar dates. */
export function daysBetween(from, to) {
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

export function formatFull(iso) {
  const date = parseISODate(iso);
  if (!date) return "";
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatRange(start, end) {
  const a = parseISODate(start);
  const b = parseISODate(end);
  if (!a) return formatFull(end);
  if (!b || start === end) return formatFull(start);
  const sameYear = a.getFullYear() === b.getFullYear();
  const sameMonth = sameYear && a.getMonth() === b.getMonth();
  if (sameMonth) {
    return `${MONTHS[a.getMonth()]} ${a.getDate()}–${b.getDate()}, ${a.getFullYear()}`;
  }
  if (sameYear) {
    return `${MONTHS_SHORT[a.getMonth()]} ${a.getDate()} – ${MONTHS_SHORT[b.getMonth()]} ${b.getDate()}, ${a.getFullYear()}`;
  }
  return `${formatFull(start)} – ${formatFull(end)}`;
}

export function countdownPhrase(days) {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1) return `In ${days} days`;
  return `${Math.abs(days)} days ago`;
}

export function countdownParts(days) {
  if (days === 0) return { num: "Today", unit: "", word: true };
  if (days === 1) return { num: "1", unit: "day", word: false };
  if (days > 1) return { num: String(days), unit: "days", word: false };
  if (days === -1) return { num: "1", unit: "day ago", word: false };
  return { num: String(Math.abs(days)), unit: "days ago", word: false };
}

export function urgency(days) {
  if (days < 0) return "past";
  if (days <= 14) return "soon";
  if (days <= 45) return "near";
  return "later";
}

function icsEscape(text) {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\n|\r/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts = [];
  let start = 0;
  let budget = 75;
  while (start < bytes.length) {
    let end = Math.min(bytes.length, start + budget);
    if (end < bytes.length) {
      while (end > start && (bytes[end] & 0xc0) === 0x80) end -= 1;
      if (end === start) end = Math.min(bytes.length, start + budget);
    }
    parts.push(new TextDecoder().decode(bytes.slice(start, end)));
    start = end;
    budget = 74;
  }
  return parts.map((part, index) => (index === 0 ? part : ` ${part}`)).join("\r\n");
}

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/**
 * All-day events. `start` is inclusive (YYYY-MM-DD). `end` is exclusive.
 * Returns a VCALENDAR string with CRLF line endings.
 */
export function buildCalendar(events) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lanternlist//Convention Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const event of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${event.uid}`);
    lines.push(`DTSTAMP:${stamp()}`);
    lines.push(`DTSTART;VALUE=DATE:${event.start.replaceAll("-", "")}`);
    lines.push(`DTEND;VALUE=DATE:${event.end.replaceAll("-", "")}`);
    lines.push(`SUMMARY:${icsEscape(event.summary)}`);
    if (event.description) lines.push(`DESCRIPTION:${icsEscape(event.description)}`);
    if (event.location) lines.push(`LOCATION:${icsEscape(event.location)}`);
    if (event.url) lines.push(`URL:${String(event.url).replace(/[\r\n]/g, "")}`);
    for (const days of event.alarms || []) {
      const count = Number(days);
      if (!Number.isInteger(count) || count < 0) continue;
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${icsEscape(`Reminder: ${event.summary}`)}`);
      lines.push(`TRIGGER:-P${count}D`);
      lines.push("END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export function fileSlug(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
}
