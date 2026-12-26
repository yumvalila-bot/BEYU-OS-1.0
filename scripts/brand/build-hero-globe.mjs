#!/usr/bin/env node
/**
 * BEYU — HERO GLOBE GEOMETRY GENERATOR
 *
 * Produces the Africa-centred orthographic globe used by the public homepage
 * hero from real geographic source data. Continental outlines are NEVER drawn
 * by hand: Africa, Madagascar, Tanzania and the world landmass are projected
 * from Natural Earth 1:110m vectors (public domain), distributed by the
 * `world-atlas` package, and clipped at the horizon by the orthographic
 * projection itself.
 *
 * OUTPUT (committed, so production builds need no geo dependency):
 *   src/components/hero-globe-geometry.generated.ts
 *
 * USAGE
 *   npm install --no-save world-atlas topojson-client d3-geo
 *   node scripts/brand/build-hero-globe.mjs
 *
 * SOURCE DATA / LICENCES
 *   Natural Earth (naturalearthdata.com) — public domain.
 *   world-atlas       — ISC, © Mike Bostock; redistribution of Natural Earth.
 *   topojson-client   — ISC, © Mike Bostock.
 *   d3-geo            — ISC, © Mike Bostock.
 *
 * DETERMINISM
 *   The generator is pure: the same source files always produce byte-identical
 *   output. Numbers are rounded to one decimal place of a 1000×1000 viewBox
 *   (≈0.4 km at the equator), which is far finer than the display size needs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature, merge } from "topojson-client";
import { geoOrthographic, geoPath, geoGraticule } from "d3-geo";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULES = path.join(ROOT, "node_modules", "world-atlas");
const OUTPUT = path.join(ROOT, "src", "components", "hero-globe-geometry.generated.ts");

/**
 * A 30° graticule: legible at hero size, and one tenth of the path data a
 * 10° graticule would cost. Latitude/longitude lines are part of the approved
 * visual treatment, not decoration on top of the geography.
 */
const GRATICULE = () => geoGraticule().stepMinor([30, 30]).stepMajor([360, 360])();

/** Projection contract — the hero globe is drawn ONCE, here. */
const VIEWBOX = 1000;
const RADIUS = 430;
/** Africa is brought to the centre of the visible hemisphere. */
const CENTRE_LONGITUDE = 19;
const CENTRE_LATITUDE = 2;
/** Institutional point of origin: Dar es Salaam, Tanzania. */
const ORIGIN = { label: "Dar es Salaam", longitude: 39.28, latitude: -6.79 };

/**
 * The African mainland states present in Natural Earth 1:110m, spelled exactly
 * as that dataset spells them. An explicit list (rather than a bounding box)
 * keeps the Arabian peninsula and the Levant out of the continental fill — a
 * bounding box around Africa would wrongly absorb them.
 *
 * Natural Earth 1:110m omits the smallest island states (São Tomé and Príncipe,
 * Comoros, Mauritius, Seychelles, Cabo Verde). They are below one pixel at hero
 * size and are deliberately not drawn rather than invented.
 */
const AFRICAN_STATES = [
  "Algeria", "Angola", "Benin", "Botswana", "Burkina Faso", "Burundi", "Cameroon",
  "Central African Rep.", "Chad", "Congo", "Dem. Rep. Congo", "Côte d'Ivoire",
  "Djibouti", "Egypt", "Eq. Guinea", "Eritrea", "Ethiopia", "Gabon", "Gambia",
  "Ghana", "Guinea", "Guinea-Bissau", "Kenya", "Lesotho", "Liberia", "Libya",
  "Malawi", "Mali", "Mauritania", "Morocco", "Mozambique", "Namibia", "Niger",
  "Nigeria", "Rwanda", "Senegal", "Sierra Leone", "Somalia", "Somaliland",
  "South Africa", "S. Sudan", "Sudan", "Tanzania", "Togo", "Tunisia", "Uganda",
  "W. Sahara", "Zambia", "Zimbabwe", "eSwatini",
];
const MADAGASCAR = "Madagascar";

function readTopology(file) {
  return JSON.parse(readFileSync(path.join(MODULES, file), "utf8"));
}

/** Trim projected SVG path data to a stable, compact precision. */
function compact(pathData, digits = 1) {
  return pathData
    .replace(/-?\d+\.\d+/g, (value) => {
      const rounded = Number(value).toFixed(digits);
      return rounded.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
    })
    .replace(/\s+/g, " ")
    .trim();
}

const countries = readTopology("countries-110m.json");
const land = readTopology("land-110m.json");

const countryGeometries = countries.objects.countries.geometries;
const nameOf = (geometry) => geometry.properties?.name ?? "";
const byName = new Map(countryGeometries.map((geometry) => [nameOf(geometry), geometry]));

const missing = [...AFRICAN_STATES, MADAGASCAR].filter((name) => !byName.has(name));
if (missing.length > 0) {
  // Fail loudly rather than silently emitting an incomplete continent.
  throw new Error(`world-atlas countries-110m is missing expected features: ${missing.join(", ")}`);
}

const africaGeometries = AFRICAN_STATES.map((name) => byName.get(name));
const madagascarGeometry = byName.get(MADAGASCAR);
const tanzaniaGeometry = byName.get("Tanzania");

const africaFeature = merge(countries, africaGeometries);
const madagascarFeature = feature(countries, madagascarGeometry);
const tanzaniaFeature = feature(countries, tanzaniaGeometry);
const landFeature = feature(land, land.objects.land);

const projection = geoOrthographic()
  .translate([VIEWBOX / 2, VIEWBOX / 2])
  .scale(RADIUS)
  .rotate([-CENTRE_LONGITUDE, -CENTRE_LATITUDE, 0])
  .clipAngle(90)
  .precision(0.4);

const toPath = geoPath(projection).digits(1);

const originPoint = projection([ORIGIN.longitude, ORIGIN.latitude]);
if (!originPoint) {
  throw new Error("The institutional point of origin is outside the visible hemisphere.");
}

const geometry = {
  viewBox: `0 0 ${VIEWBOX} ${VIEWBOX}`,
  centre: { x: VIEWBOX / 2, y: VIEWBOX / 2 },
  radius: RADIUS,
  projection: {
    type: "orthographic",
    centreLongitude: CENTRE_LONGITUDE,
    centreLatitude: CENTRE_LATITUDE,
    clipAngle: 90,
    source: "Natural Earth 1:110m via world-atlas",
  },
  paths: {
    land: compact(toPath(landFeature)),
    africa: compact(toPath(africaFeature)),
    madagascar: compact(toPath(madagascarFeature)),
    tanzania: compact(toPath(tanzaniaFeature)),
    graticule: compact(toPath(GRATICULE())),
  },
  origin: {
    label: ORIGIN.label,
    longitude: ORIGIN.longitude,
    latitude: ORIGIN.latitude,
    x: Number(originPoint[0].toFixed(1)),
    y: Number(originPoint[1].toFixed(1)),
  },
  // "Continents before islands" — a later path must never be covered by an
  // earlier one, and Madagascar must be drawn after the continental fill.
  renderOrder: ["land", "graticule", "africa", "madagascar", "tanzania"],
};

const output = `/**
 * GENERATED FILE — DO NOT EDIT BY HAND.
 *
 * Africa-centred orthographic globe geometry for the BEYU public homepage hero.
 *
 * Regenerate with:
 *   npm install --no-save world-atlas topojson-client d3-geo
 *   node scripts/brand/build-hero-globe.mjs
 *
 * SOURCE: Natural Earth 1:110m land and country vectors (public domain),
 * distributed by the ISC-licensed \`world-atlas\` package and projected with the
 * ISC-licensed \`d3-geo\` orthographic projection. Continental outlines are
 * therefore geographic data, not hand-drawn artwork, and the projection clips
 * every path at the visible horizon.
 *
 * PROJECTION: orthographic, centred on ${CENTRE_LONGITUDE}°E ${CENTRE_LATITUDE}°N, so Africa sits at the
 * centre of the sphere and Madagascar appears in its true position off the
 * south-east coast, $\u2248$400 km east of Mozambique.
 */
export type HeroGlobeGeometry = typeof HERO_GLOBE_GEOMETRY;

export const HERO_GLOBE_GEOMETRY = ${JSON.stringify(geometry, null, 2)} as const;

/** The four paths the hero globe renders, in paint order. */
export const HERO_GLOBE_PATHS = HERO_GLOBE_GEOMETRY.paths;
`;

writeFileSync(OUTPUT, output, "utf8");

const bytes = Buffer.byteLength(output, "utf8");
console.log(`hero globe geometry → ${path.relative(ROOT, OUTPUT)} (${bytes} bytes)`);
for (const [key, value] of Object.entries(geometry.paths)) {
  console.log(`  ${key.padEnd(10)} ${String(value.length).padStart(6)} chars`);
}
console.log(`  origin ${geometry.origin.label} → ${geometry.origin.x},${geometry.origin.y}`);
