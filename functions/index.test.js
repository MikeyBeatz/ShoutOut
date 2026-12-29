import test from 'node:test';
import assert from 'node:assert/strict';
import { geocodingPeriod, monthlyGeocodingLimit, normalizeGeoapifyGeography, geographyCacheKey, createGeoapifyResolver } from './geography_provider.js';
import { handleShoutGeography } from './geography_host.js';
const point = { latitude: 50.53, longitude: 14.13 };
const payload = { results: [{ country_code: 'cz', state_code: 'CZ-42', state: 'Ustecky', city: 'Usti', place_id: 'place-1', formatted: 'Must not be retained', housenumber: 'No' }] };
test('preserves the explicit monthly ceiling, not a claim about a billing allowance', () => {
  assert.equal(monthlyGeocodingLimit, 9500); assert.equal(geocodingPeriod(new Date('2026-08-25T12:00:00Z')), '2026-08');
});
test('Geoapify projection retains canonical geography and attribution without street/address fields', () => {
  const g = normalizeGeoapifyGeography(payload, point);
  assert.equal(g.countryCode, 'CZ'); assert.equal(g.subdivisionCode, 'CZ-42'); assert.equal(g.localityName, 'Usti');
  assert.equal(g.provider, 'geoapify'); assert.equal(g.attribution.source, 'OpenStreetMap');
  assert(!('formatted' in g)); assert(!('housenumber' in g));
  assert.equal(normalizeGeoapifyGeography({ results: [{ country_code: 'us', state_code: 'CA' }] }, point).subdivisionCode, null);
});
test('Czech region uses an explicit Geoapify ISO code, never a name or postal abbreviation', () => {
  const region = fields => normalizeGeoapifyGeography({ results: [{ country_code: 'cz', ...fields }] }, point).subdivisionCode;
  assert.equal(region({ state: 'Ústecký kraj', state_code: 'UL', iso3166_2: 'CZ-42' }), 'CZ-42');
  for (const code of ['10', '20', '31', '32', '41', '42', '51', '52', '53', '63', '64', '71', '72', '80']) {
    const iso = 'CZ-' + code;
    assert.equal(region({ iso3166_2: iso }), iso);
    assert.equal(region({ state_code: iso }), iso);
    assert.equal(region({ state_code: iso, iso3166_2: iso }), iso);
  }
  for (const fields of [
    { state: 'Ústecký kraj', city: 'Litoměřice', state_code: '42' },
    { state: 'Ústecký', county_code: 'CZ-42' },
    { state_code: 'CZ-41', iso3166_2: 'CZ-42' },
    { state_code: 'SK-42', iso3166_2: 'CZ-42' },
    { state_code: 'CZ-42', iso3166_2: 'DE-BE' },
    { country_code: 'sk', iso3166_2: 'CZ-42' },
  ]) assert.equal(region(fields), null);
  for (const invalid of ['CZ-00', 'CZ-99', 'CZ-423', 'CZ-42 ', 'cz-42', '42', 42, ['CZ-42'], { code: 'CZ-42' }]) {
    assert.equal(region({ iso3166_2: invalid }), null);
    assert.equal(region({ state_code: invalid }), null);
  }
  assert.equal(region({ country_code: 'us', state_code: 'US-CA' }), 'US-CA');
  assert.equal(region({ country_code: 'us', state_code: 'CA', iso3166_2: 'US-CA' }), null);
});
test('zero results is distinguished from malformed country and oversized result set', () => {
  assert.equal(normalizeGeoapifyGeography({ results: [] }, point).resolutionStatus, 'zeroResults');
  for (const p of [{}, { results: [{}] }, { results: [{}, {}] }]) assert.throws(() => normalizeGeoapifyGeography(p, point), /geography-provider-/);
});
test('cache identity uses exact canonical coordinates and resolver version, never a coarse cell', () => {
  assert.notEqual(geographyCacheKey(point), geographyCacheKey({ ...point, latitude: 50.5300001 }));
  assert.equal(geographyCacheKey({ latitude: -0, longitude: 0 }), geographyCacheKey({ latitude: 0, longitude: 0 }));
  assert.throws(() => geographyCacheKey({ latitude: NaN, longitude: 0 }), /coordinates/);
});
test('provider is bounded, sends exact original coordinates, and redacts transport/key details', async () => {
  let calls = 0;
  const resolve = createGeoapifyResolver({ apiKey: () => 'private-fixture-key', fetchImpl: async url => {
    calls++; assert.equal(url.hostname, 'api.geoapify.com'); assert.equal(url.searchParams.get('lat'), '50.53');
    return new globalThis.Response(JSON.stringify(payload));
  } });
  assert.equal((await resolve(point)).countryCode, 'CZ'); assert.equal(calls, 1);
  const broken = createGeoapifyResolver({ apiKey: () => 'private-fixture-key', fetchImpl: async () => { throw Error('private-fixture-key'); } });
  await assert.rejects(broken(point), e => e.message === 'geography-provider-transport' && !e.message.includes('private-fixture-key'));
  const large = createGeoapifyResolver({ apiKey: () => 'x', fetchImpl: async () => new globalThis.Response('x'.repeat(65537)) });
  await assert.rejects(large(point), /response-size/);
});
test('provider timeout aborts the request and reports only the typed reason', async () => {
  const resolve = createGeoapifyResolver({ apiKey: () => 'private-fixture-key', timeoutMs: 5, fetchImpl: (url, { signal }) => new Promise((yes, no) => {
    signal.addEventListener('abort', () => no(Error('private-fixture-key')), { once: true });
  }) });
  await assert.rejects(resolve(point), /geography-provider-timeout/);
});
test('unactivated geography host constructs neither database nor provider', async () => {
  let accessed = false;
  assert.deepEqual(await handleShoutGeography({}, { openRuntime() { accessed = true; throw Error('access'); } }), { status: 'off', providerCalls: 0 });
  assert.equal(accessed, false);
});
