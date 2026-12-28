import test from 'node:test';
import assert from 'node:assert/strict';
import { dayTimes, sunAt, zonedInstant } from '../src/services/solarPosition.ts';
import { cities, defaultSite } from '../src/data/cities.ts';

const kyiv = { latitude: 50.4501, longitude: 30.5234, timeZone: 'Europe/Kyiv' };
const newYork = { latitude: 40.7128, longitude: -74.006, timeZone: 'America/New_York' };
const near = (actual: number, expected: number, tolerance = 4): void =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} not within ${tolerance} of ${expected}`,
  );
const degrees = (radians: number): number => (radians * 180) / Math.PI;

test('sunrise and sunset match published local times within minutes', () => {
  const summer = dayTimes('2024-06-21', kyiv);
  near(summer.sunrise!, 4 * 60 + 47);
  near(summer.sunset!, 21 * 60 + 13);
  const winter = dayTimes('2024-12-21', newYork);
  near(winter.sunrise!, 7 * 60 + 16);
  near(winter.sunset!, 16 * 60 + 32);
});

test('the sun is overhead at the equator on the equinox and due south at northern noon', () => {
  const equator = sunAt('2024-03-20', 12 * 60 + 7, { latitude: 0, longitude: 0, timeZone: 'UTC' });
  assert.ok(degrees(equator.altitude) > 88);
  const noon = dayTimes('2024-06-21', kyiv).solarNoon;
  near(degrees(sunAt('2024-06-21', noon!, kyiv).azimuth), 180, 1);
});

test('polar day and polar night are reported without sunrise times', () => {
  const tromso = { latitude: 69.6492, longitude: 18.9553, timeZone: 'Europe/Oslo' };
  assert.equal(dayTimes('2024-06-21', tromso).polar, 'day');
  assert.equal(dayTimes('2024-12-21', tromso).polar, 'night');
  assert.equal(dayTimes('2024-12-21', tromso).sunrise, null);
});

test('zoned instants respect daylight saving offsets', () => {
  assert.equal(
    zonedInstant('2024-07-01', 12 * 60, 'Europe/Kyiv').toISOString(),
    '2024-07-01T09:00:00.000Z',
  );
  assert.equal(
    zonedInstant('2024-01-15', 12 * 60, 'Europe/Kyiv').toISOString(),
    '2024-01-15T10:00:00.000Z',
  );
});

test('the default site finds a listed city when the browser reports a legacy time zone name', () => {
  const previous = process.env.TZ;
  try {
    for (const { name, timeZone } of cities) {
      process.env.TZ = timeZone;
      assert.equal(defaultSite().timeZone, timeZone, name);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
