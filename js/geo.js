/** Distance and city lookup. No network. */

export function norm(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\bsaint\b/g, "st")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function cityLabel(city) {
  if (!city) return "";
  if (city.label) return city.label;
  return `${city.n}, ${city.a}`;
}

/** Great-circle distance in miles. */
export function milesBetween(a, b) {
  if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) return null;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const lat1 = a.lat * toRad;
  const lat2 = b.lat * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const ALIASES = {
  nyc: "new york city",
  la: "los angeles",
  dc: "washington dc",
  philly: "philadelphia",
  indy: "indianapolis",
  nola: "new orleans",
  kc: "kansas city",
  sf: "san francisco",
  vegas: "las vegas",
  okc: "oklahoma city",
  slc: "salt lake city",
  atx: "austin",
};

const STATE_ABBR = {
  alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co",
  connecticut: "ct", delaware: "de", florida: "fl", georgia: "ga", hawaii: "hi", idaho: "id",
  illinois: "il", indiana: "in", iowa: "ia", kansas: "ks", kentucky: "ky", louisiana: "la",
  maine: "me", maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn",
  mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv",
  "new hampshire": "nh", "new jersey": "nj", "new mexico": "nm", "new york": "ny",
  "north carolina": "nc", "north dakota": "nd", ohio: "oh", oklahoma: "ok", oregon: "or",
  pennsylvania: "pa", "rhode island": "ri", "south carolina": "sc", "south dakota": "sd",
  tennessee: "tn", texas: "tx", utah: "ut", vermont: "vt", virginia: "va", washington: "wa",
  "west virginia": "wv", wisconsin: "wi", wyoming: "wy", "district of columbia": "dc",
  alberta: "ab", "british columbia": "bc", manitoba: "mb", "new brunswick": "nb",
  newfoundland: "nl", "nova scotia": "ns", ontario: "on", "prince edward island": "pe",
  quebec: "qc", saskatchewan: "sk",
};

/** "austin texas" becomes "austin tx". A lone state name is left alone, so "new york" still finds the city. */
function expandState(q) {
  const tokens = q.split(" ");
  for (let size = Math.min(3, tokens.length - 1); size >= 1; size -= 1) {
    const abbr = STATE_ABBR[tokens.slice(-size).join(" ")];
    if (abbr) return `${tokens.slice(0, -size).join(" ")} ${abbr}`;
  }
  return q;
}

/** True when two short strings differ by at most one added, dropped, changed, or swapped letter. */
function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) {
    return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.slice(i) === long.slice(i + 1);
}

/**
 * Cities are stored largest-first. Prefix matches come before other matches,
 * and each group keeps that population order. Two typed characters are enough.
 * Short nicknames (NYC, Indy) and full state names work. When nothing matches,
 * a one-letter typo in the first letters of a city name is forgiven.
 */
export function searchCities(cities, query, limit = 8) {
  let q = norm(query);
  if (q.length < 2) return [];
  q = expandState(ALIASES[q] || q);
  const tokens = q.split(" ").filter(Boolean);
  const starts = [];
  const rest = [];
  for (const city of cities) {
    const name = norm(city.n);
    const blob = `${name} ${city.a.toLowerCase()}`;
    if (!tokens.every((token) => blob.includes(token))) continue;
    const bucket = name.startsWith(tokens[0]) ? starts : rest;
    if (bucket.length < limit) bucket.push(city);
    if (starts.length >= limit) break;
  }
  const found = starts.concat(rest).slice(0, limit);
  if (found.length || q.length < 4) return found;
  const typo = [];
  for (const city of cities) {
    const name = norm(city.n);
    if (name[0] !== q[0]) continue;
    const near = [q.length - 1, q.length, q.length + 1].some((size) => withinOneEdit(name.slice(0, size), q));
    if (near) typo.push(city);
    if (typo.length >= limit) break;
  }
  return typo;
}

export function nearestCity(cities, lat, lon) {
  let best = null;
  let bestMiles = Infinity;
  for (const city of cities) {
    const miles = milesBetween({ lat, lon }, city);
    if (miles != null && miles < bestMiles) {
      best = city;
      bestMiles = miles;
    }
  }
  return best ? { city: best, miles: bestMiles } : null;
}
