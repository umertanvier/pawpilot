import 'server-only';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * US ZIP codes → state, place and approximate coordinates (GeoNames, CC BY 4.0).
 * Loaded once, on first use, from us-zips.tsv next to this file.
 */
export const ZIP_ATTRIBUTION = 'ZIP code locations © GeoNames (geonames.org), CC BY 4.0.';

export interface ZipInfo {
  zip: string;
  state: string;
  city: string;
  lat: number;
  lon: number;
}

let table: Map<string, ZipInfo> | null = null;

function load(): Map<string, ZipInfo> {
  if (table) return table;
  const candidates = [
    path.join(process.cwd(), 'src/server/data/us-zips.tsv'),
    path.join(process.cwd(), 'apps/web/src/server/data/us-zips.tsv'),
  ];
  const file = candidates.find((p) => existsSync(p));
  const m = new Map<string, ZipInfo>();
  if (file)
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const [zip, state, city, lat, lon] = line.split('\t');
      if (zip && state)
        m.set(zip, { zip, state, city: city ?? '', lat: Number(lat), lon: Number(lon) });
    }
  table = m;
  return m;
}

export function lookupZip(zip: string): ZipInfo | null {
  return load().get(zip) ?? null;
}

/** Great-circle distance in miles. */
export function milesBetween(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
