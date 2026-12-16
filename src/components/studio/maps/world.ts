"use client";
// The world's land, loaded once per page and shared by every map that needs it.
import * as topojson from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import type { Topology, GeometryCollection } from "topojson-specification";

export const WORLD_URL = "/classics/vendor/world-atlas-2.0.2-countries-50m.json";

let world: Promise<FeatureCollection<Geometry>> | null = null;

export function loadWorld(): Promise<FeatureCollection<Geometry>> {
  world ??= fetch(WORLD_URL)
    .then((r) => {
      if (!r.ok) throw new Error("The world map didn’t load.");
      return r.json() as Promise<Topology<{ countries: GeometryCollection }>>;
    })
    .then((t) => topojson.feature(t, t.objects.countries) as FeatureCollection<Geometry>)
    .catch((e) => { world = null; throw e; });
  return world;
}

/** "51.512° N, 0.124° W" */
export function formatLatLon(lat: number, lon: number): string {
  const f = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(3)}° ${v >= 0 ? pos : neg}`;
  return `${f(lat, "N", "S")}, ${f(lon, "E", "W")}`;
}
