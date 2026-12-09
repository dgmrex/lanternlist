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

/**
 * Cities are stored largest-first. Prefix matches come before other matches,
 * and each group keeps that population order. Two typed characters are enough.
 */
export function searchCities(cities, query, limit = 8) {
  const q = norm(query);
  if (q.length < 2) return [];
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
  return starts.concat(rest).slice(0, limit);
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
