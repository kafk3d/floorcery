const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const J0 = 0.0009;
const OBLIQUITY = RAD * 23.4397;
const HORIZON = RAD * -0.833;

const toDays = (date) => date.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
const fromJulian = (julian) => new Date((julian + 0.5 - J1970) * DAY_MS);
const meanAnomaly = (days) => RAD * (357.5291 + 0.98560028 * days);
function eclipticLongitude(anomaly) {
  const center =
    RAD *
    (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  return anomaly + center + RAD * 102.9372 + Math.PI;
}
const declination = (longitude) => Math.asin(Math.sin(OBLIQUITY) * Math.sin(longitude));
const rightAscension = (longitude) =>
  Math.atan2(Math.sin(longitude) * Math.cos(OBLIQUITY), Math.cos(longitude));

export function sunPosition(date, latitude, longitude) {
  const west = RAD * -longitude,
    phi = RAD * latitude,
    days = toDays(date),
    lon = eclipticLongitude(meanAnomaly(days)),
    dec = declination(lon),
    hour = RAD * (280.16 + 360.9856235 * days) - west - rightAscension(lon);
  const south = Math.atan2(
    Math.sin(hour),
    Math.cos(hour) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi),
  );
  return {
    azimuth: (south + Math.PI + 2 * Math.PI) % (2 * Math.PI),
    altitude: Math.asin(
      Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hour),
    ),
  };
}

export function sunTimes(date, latitude, longitude) {
  const west = RAD * -longitude,
    phi = RAD * latitude,
    cycle = Math.round(toDays(date) - J0 - west / (2 * Math.PI)),
    approx = J0 + west / (2 * Math.PI) + cycle,
    anomaly = meanAnomaly(approx),
    lon = eclipticLongitude(anomaly),
    dec = declination(lon),
    transit = (value) => J2000 + value + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * lon),
    noon = transit(approx),
    cosine = (Math.sin(HORIZON) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (cosine > 1) return { solarNoon: fromJulian(noon), polar: 'night' };
  if (cosine < -1) return { solarNoon: fromJulian(noon), polar: 'day' };
  const set = transit(J0 + (Math.acos(cosine) + west) / (2 * Math.PI) + cycle);
  return {
    solarNoon: fromJulian(noon),
    sunrise: fromJulian(noon - (set - noon)),
    sunset: fromJulian(set),
    polar: null,
  };
}

const formatters = new Map();
function zoneParts(date, timeZone) {
  if (!formatters.has(timeZone))
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      }),
    );
  return Object.fromEntries(
    formatters
      .get(timeZone)
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );
}

export function zoneOffset(timeZone, date) {
  const p = zoneParts(date, timeZone);
  return (
    (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.valueOf()) / 60000
  );
}

export function zonedInstant(isoDate, minutes, timeZone) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const guess = Date.UTC(year, month - 1, day, 0, minutes);
  const first = guess - zoneOffset(timeZone, new Date(guess)) * 60000;
  return new Date(guess - zoneOffset(timeZone, new Date(first)) * 60000);
}

export function minutesInZone(date, timeZone) {
  const p = zoneParts(date, timeZone);
  return p.hour * 60 + p.minute + p.second / 60;
}

export function isoDateInZone(date, timeZone) {
  const p = zoneParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function dayTimes(isoDate, site) {
  const times = sunTimes(
    zonedInstant(isoDate, 12 * 60, site.timeZone),
    site.latitude,
    site.longitude,
  );
  const local = (value) => (value ? minutesInZone(value, site.timeZone) : null);
  return {
    polar: times.polar,
    sunrise: local(times.sunrise),
    sunset: local(times.sunset),
    solarNoon: local(times.solarNoon),
  };
}

export function sunAt(isoDate, minutes, site) {
  return sunPosition(zonedInstant(isoDate, minutes, site.timeZone), site.latitude, site.longitude);
}
