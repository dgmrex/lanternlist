import assert from "node:assert/strict";
import {
  addDays,
  buildCalendar,
  countdownPhrase,
  daysBetween,
  formatRange,
  parseISODate,
} from "../js/calendar.js";

const dec9 = parseISODate("2026-12-09");
const jan10 = parseISODate("2027-01-10");
const may23 = parseISODate("2027-05-23");
const july11 = parseISODate("2026-07-11");

assert.equal(daysBetween(dec9, jan10), 32);
assert.equal(daysBetween(dec9, may23), 165);
assert.equal(daysBetween(dec9, july11), -151);
assert.equal(countdownPhrase(32), "In 32 days");
assert.equal(countdownPhrase(0), "Today");
assert.equal(countdownPhrase(1), "Tomorrow");
assert.equal(countdownPhrase(-151), "151 days ago");
assert.equal(formatRange("2027-08-05", "2027-08-08"), "August 5–8, 2027");
assert.equal(formatRange("2027-03-18", "2027-03-21"), "March 18–21, 2027");
assert.equal(addDays("2027-08-08", 1), "2027-08-09");
assert.equal(addDays("2027-01-31", 1), "2027-02-01");
assert.equal(addDays("2028-02-28", 1), "2028-02-29");
assert.equal(parseISODate("2027-02-31"), null);

const ics = buildCalendar([
  {
    uid: "lanternlist-gen-con@lanternlist.local",
    summary: "Gen Con 2027",
    start: "2027-08-05",
    end: "2027-08-09",
    description: "Indianapolis, Indiana\nConfirm the dates on the convention's site.",
    location: "Indianapolis, Indiana",
    url: "https://www.gencon.com/",
  },
  {
    uid: "lanternlist-gen-con-event-registration-2027-05-23@lanternlist.local",
    summary: "Gen Con 2027: Event registration opens",
    start: "2027-05-23",
    end: addDays("2027-05-23", 1),
    description: "Source: https://www.gencon.com/host/eo-gm",
    url: "https://www.gencon.com/host/eo-gm",
  },
]);

assert.match(ics, /DTSTART;VALUE=DATE:20270805/);
assert.match(ics, /DTEND;VALUE=DATE:20270809/);
assert.match(ics, /DTSTART;VALUE=DATE:20270523/);
assert.match(ics, /DTEND;VALUE=DATE:20270524/);
assert.match(ics, /SUMMARY:Gen Con 2027: Event registration opens/);
assert.ok(ics.endsWith("\r\n"));
assert.ok(!ics.includes("\n\n"));

const folded = buildCalendar([
  {
    uid: "lanternlist-long@lanternlist.local",
    summary: "Aärdcon, friends",
    start: "2027-06-01",
    end: "2027-06-02",
    description: `Confirm this date. ${"word ".repeat(40)}`,
    url: "https://example.com/con",
  },
]);
for (const line of folded.split("\r\n").filter(Boolean)) {
  assert.ok(new TextEncoder().encode(line).length <= 75, line);
}
const unfolded = folded.replace(/\r\n[ \t]/g, "");
assert.match(unfolded, /SUMMARY:Aärdcon\\, friends/);
assert.match(unfolded, /DESCRIPTION:Confirm this date\./);

const reminded = buildCalendar([
  {
    uid: "lanternlist-reminder@lanternlist.local",
    summary: "Gen Con 2027: Event registration opens",
    start: "2027-05-23",
    end: "2027-05-24",
    alarms: [7, 1],
  },
]);
assert.match(reminded, /TRIGGER:-P7D/);
assert.match(reminded, /TRIGGER:-P1D/);
assert.equal(reminded.match(/BEGIN:VALARM/g).length, 2);
for (const line of reminded.split("\r\n").filter(Boolean)) {
  assert.ok(new TextEncoder().encode(line).length <= 75, line);
}

console.log("ics tests ok");
