import { setTimeout, clearTimeout } from 'node:timers';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { encodeGeohash } from './geohash.js';

export const geographyResolverVersion = 'geoapify-v1';
export const monthlyGeocodingLimit = 9500; // Preserved ceiling, not production capacity.
export const geocodingPeriod = date => date.toISOString().slice(0, 7);
export class GeographyProviderError extends Error {
  constructor(kind) { super(`geography-provider-${kind}`); this.kind = kind; }
}
export function geographyCoordinates(value) {
  if (!value || !Number.isFinite(value.latitude) || !Number.isFinite(value.longitude) ||
      Math.abs(value.latitude) > 90 || Math.abs(value.longitude) > 180) throw new Error('invalid-geography-coordinates');
  return { latitude: value.latitude === 0 ? 0 : value.latitude, longitude: value.longitude === 0 ? 0 : value.longitude };
}
export function geographyCacheKey(location) {
  const { latitude, longitude } = geographyCoordinates(location);
  return createHash('sha256').update(JSON.stringify([geographyResolverVersion, latitude, longitude, 'en'])).digest('hex');
}
const label = value => typeof value === 'string' && value.length <= 200 && ![...value].some(c => c.charCodeAt(0) < 32) ? value : null;

// ISO 3166-2:CZ regions only (UNECE UN/LOCODE subdivision list). A district,
// translated name or postal abbreviation cannot confer a region's authority.
const czechRegions = new Set([
  'CZ-10', 'CZ-20', 'CZ-31', 'CZ-32', 'CZ-41', 'CZ-42', 'CZ-51',
  'CZ-52', 'CZ-53', 'CZ-63', 'CZ-64', 'CZ-71', 'CZ-72', 'CZ-80',
]);
export function geographyForPublication(result) {
  // Cached v1 results may predate the Czech region check. Keep the original
  // immutable so the transaction can still compare it with the cache.
  return result.countryCode === 'CZ' && result.subdivisionCode != null && !czechRegions.has(result.subdivisionCode)
    ? { ...result, subdivisionCode: null } : result;
}

function subdivisionCode(countryCode, { state_code: state, iso3166_2: iso }) {
  if (countryCode !== 'CZ') {
    return typeof state === 'string' && new RegExp(`^${countryCode}-[A-Z0-9-]{1,8}$`).test(state) ? state : null;
  }
  // Geoapify can supply both a short state_code and a separate, full ISO
  // code. Never pick between conflicting fully qualified codes.
  if (iso != null && typeof state === 'string' && state.includes('-') && state !== iso) return null;
  const code = iso ?? state;
  return czechRegions.has(code) ? code : null;
}

export function normalizeGeoapifyGeography(payload, location) {
  const point = geographyCoordinates(location), geohash = encodeGeohash(point.latitude, point.longitude);
  if (!Array.isArray(payload?.results) || payload.results.length > 1) throw new GeographyProviderError('invalid-result');
  const base = { schemaVersion: 1, geohash, provider: 'geoapify', resolverVersion: geographyResolverVersion,
    attribution: { provider: 'Geoapify', url: 'https://www.geoapify.com/', source: 'OpenStreetMap', sourceUrl: 'https://www.openstreetmap.org/copyright' } };
  if (!payload.results.length) return { ...base, resolutionStatus: 'zeroResults' };
  const result = payload.results[0];
  if (!result || Object.getPrototypeOf(result) !== Object.prototype) throw new GeographyProviderError('invalid-result');
  const countryCode = typeof result.country_code === 'string' ? result.country_code.toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(countryCode)) throw new GeographyProviderError('invalid-country');
  return { ...base, resolutionStatus: 'resolved', countryCode,
    subdivisionCode: subdivisionCode(countryCode, result),
    providerSubdivisionName: label(result.state), localityName: label(result.city ?? result.town ?? result.village),
    providerPlaceId: typeof result.place_id === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(result.place_id) ? result.place_id : null };
}
export function createGeoapifyResolver({ apiKey, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  if (typeof apiKey !== 'function' || typeof fetchImpl !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw new Error('invalid-geography-provider-options');
  return async location => {
    const point = geographyCoordinates(location), key = apiKey();
    if (typeof key !== 'string' || !key) throw new GeographyProviderError('unconfigured');
    const url = new URL('https://api.geoapify.com/v1/geocode/reverse');
    for (const [k, v] of Object.entries({ lat: point.latitude, lon: point.longitude, format: 'json', lang: 'en', limit: 1, apiKey: key })) url.searchParams.set(k, String(v));
    const controller = new globalThis.AbortController(), timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { signal: controller.signal, redirect: 'error' });
      if (!response.ok) throw new GeographyProviderError(response.status === 429 ? 'quota' : 'http');
      const length = response.headers?.get('content-length');
      if (length && (!/^\d+$/.test(length) || Number(length) > 65536)) throw new GeographyProviderError('response-size');
      // Bound the body while reading; a dishonest/missing Content-Length cannot
      // cause an unlimited allocation. No response body or URL is logged.
      let size = 0; const chunks = [], reader = response.body?.getReader();
      if (!reader) throw new GeographyProviderError('invalid-response');
      try {
        for (;;) { const { done, value } = await reader.read(); if (done) break;
          size += value.byteLength; if (size > 65536) throw new GeographyProviderError('response-size'); chunks.push(Buffer.from(value)); }
      } finally { await reader.cancel().catch(() => {}); }
      return normalizeGeoapifyGeography(JSON.parse(Buffer.concat(chunks).toString('utf8')), point);
    } catch (error) {
      if (error instanceof GeographyProviderError) throw error;
      throw new GeographyProviderError(controller.signal.aborted ? 'timeout' : 'transport');
    } finally { clearTimeout(timeout); }
  };
}
