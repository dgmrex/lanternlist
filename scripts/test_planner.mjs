import assert from "node:assert/strict";
import { milesBetween, norm, searchCities } from "../js/geo.js";
import { decodeParty, encodeParty } from "../js/party.js";

const indy = { lat: 39.7684, lon: -86.158 };
const columbus = { lat: 39.9612, lon: -82.9988 };
const miles = milesBetween(indy, columbus);
assert.ok(miles > 150 && miles < 190, miles);

assert.equal(norm("St. Louis Park"), "st louis park");
assert.equal(norm("Montréal"), "montreal");

const cities = [
  { n: "Madison", a: "WI", c: "US", lat: 43.07, lon: -89.4, p: 280000 },
  { n: "Madison", a: "AL", c: "US", lat: 34.7, lon: -86.75, p: 47000 },
  { n: "Madera", a: "CA", c: "US", lat: 36.96, lon: -120.06, p: 66000 },
];
const found = searchCities(cities, "madi");
assert.equal(found[0].a, "WI");
assert.equal(found.length, 2);
assert.equal(found[1].a, "AL");
assert.equal(searchCities(cities, "m").length, 0);

const plan = {
  con: "gen-con",
  party: 4,
  badge: 80,
  nights: 3,
  hotel: 150,
  food: 40,
  checks: { badges: true, hotel: false, events: false, gas: true },
};
const again = decodeParty(encodeParty(plan));
assert.equal(again.con, "gen-con");
assert.equal(again.party, 4);
assert.equal(again.checks.badges, true);
assert.equal(again.checks.gas, true);
assert.equal(decodeParty("%%%"), null);

console.log("planner tests ok");