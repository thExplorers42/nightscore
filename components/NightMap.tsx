"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { PIN_COLOR, PIN_LABEL, routeColor } from "@/lib/palette";
import type { LatLon, RoutePlan } from "@/lib/types";

interface NightMapProps {
  routes: RoutePlan[];
  selectedId: string | null;
  origin: LatLon | null;
  destination: LatLon | null;
  loading: boolean;
  onSelect: (id: string) => void;
}

type MapLibre = typeof import("maplibre-gl");
type GeoSource = { setData: (data: GeoJSON.FeatureCollection) => void };

export function NightMap({
  routes,
  selectedId,
  origin,
  destination,
  loading,
  onSelect,
}: NightMapProps) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const libRef = useRef<MapLibre | null>(null);
  const fitted = useRef("");
  const onSelectRef = useRef(onSelect);
  const snapshot = useRef({ routes, selectedId, origin, destination });
  onSelectRef.current = onSelect;
  snapshot.current = { routes, selectedId, origin, destination };

  useEffect(() => {
    let dead = false;
    let observer: ResizeObserver | null = null;
    if (!holder.current) return;

    void (async () => {
      const maplibregl = await import("maplibre-gl");
      if (dead || !holder.current) return;
      libRef.current = maplibregl;
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
      const here = snapshot.current.origin;
      const map = new maplibregl.Map({
        container: holder.current,
        style: "https://tiles.openfreemap.org/styles/dark",
        center: here ? [here.lon, here.lat] : [0, 0],
        zoom: here ? 13 : 1.5,
        attributionControl: { compact: true },
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        map.on("load", () => {
          map.resize();
        if (dead) return;
        addEmpty(map, "routes");
        addEmpty(map, "gap");
        addEmpty(map, "places");
        addEmpty(map, "ends");
        map.addLayer({
          id: "routes",
          type: "line",
          source: "routes",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["case", ["==", ["get", "selected"], 1], 7, 3.5],
            "line-opacity": ["case", ["==", ["get", "selected"], 1], 0.95, 0.42],
          },
        });
        map.addLayer({
          id: "gap",
          type: "line",
          source: "gap",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#e07a68",
            "line-width": 5,
            "line-dasharray": [1.1, 1.3],
            "line-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "places",
          type: "circle",
          source: "places",
          paint: {
            "circle-radius": [
              "case",
              ["==", ["get", "kind"], "camera"],
              4,
              ["==", ["get", "selected"], 1],
              6.5,
              5,
            ],
            "circle-color": ["get", "color"],
            "circle-opacity": ["case", ["==", ["get", "selected"], 1], 0.95, 0.72],
            "circle-stroke-width": ["case", ["==", ["get", "always"], 1], 2, 0],
            "circle-stroke-color": "#fff8ea",
          },
        });
        map.addLayer({
          id: "ends",
          type: "circle",
          source: "ends",
          paint: {
            "circle-radius": 6,
            "circle-color": ["get", "color"],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#0c0e13",
          },
        });
        map.on("click", (event) => {
          const placeHits = map.queryRenderedFeatures(event.point, { layers: ["places"] });
          const place = placeHits[0];
          if (place) {
            const name = escapeHtml(String(place.properties?.name ?? "Place"));
            const kind = String(place.properties?.kind ?? "");
            const label = PIN_LABEL[kind as keyof typeof PIN_LABEL] ?? "Place";
            const always = place.properties?.always === 1 ? " · open 24/7" : "";
            new maplibregl.Popup({ closeButton: false, offset: 12, className: "night-popup" })
              .setLngLat(event.lngLat)
              .setHTML(`<strong>${name}</strong><span>${escapeHtml(label)}${always}</span>`)
              .addTo(map);
            return;
          }
          const routeHits = map.queryRenderedFeatures(event.point, { layers: ["routes"] });
          const id = routeHits[0]?.properties?.id;
          if (id) onSelectRef.current(String(id));
        });
        map.on("mouseenter", "routes", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "routes", () => {
          map.getCanvas().style.cursor = "";
        });
        draw(map, maplibregl);
      });
      mapRef.current = map;
      const observed = holder.current;
      observer = new ResizeObserver(() => map.resize());
      if (observed) observer.observe(observed);
    })();

    return () => {
      dead = true;
      observer?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || !map.isStyleLoaded() || !map.getSource("routes")) return;
    draw(map, maplibregl);
  }, [routes, selectedId, origin, destination]);

  return (
    <div className="map-wrap">
      <div ref={holder} className="map" />
      {loading ? <div className="map-scrim">Finding routes</div> : null}
    </div>
  );

  function draw(map: import("maplibre-gl").Map, maplibregl: MapLibre) {
    const data = snapshot.current;
    const selected = data.routes.find((route) => route.id === data.selectedId) ?? data.routes[0];
    const selectedKey = data.selectedId ?? selected?.id;
    source(map, "routes").setData({
      type: "FeatureCollection",
      features: [...data.routes]
        .sort((a, b) => Number(a.id === selectedKey) - Number(b.id === selectedKey))
        .map((route) => ({
          type: "Feature",
          properties: {
            id: route.id,
            color: routeColor(data.routes.findIndex((item) => item.id === route.id)),
            selected: route.id === selectedKey ? 1 : 0,
          },
          geometry: { type: "LineString", coordinates: route.geometry },
        })),
    });
    source(map, "gap").setData({
      type: "FeatureCollection",
      features:
        selected && selected.darkGap.length > 1
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: { type: "LineString", coordinates: selected.darkGap },
              },
            ]
          : [],
    });
    const seenPins = new Set<string>();
    const pinFeatures = [];
    const orderedRoutes = [...data.routes].sort((a, b) => Number(b.id === selectedKey) - Number(a.id === selectedKey));
    for (const route of orderedRoutes) {
      for (const place of route.places) {
        if (seenPins.has(place.id)) continue;
        seenPins.add(place.id);
        pinFeatures.push({
          type: "Feature" as const,
          properties: {
            name: place.name,
            kind: place.kind,
            color: PIN_COLOR[place.kind],
            always: place.alwaysOpen ? 1 : 0,
            selected: route.id === selectedKey ? 1 : 0,
          },
          geometry: { type: "Point" as const, coordinates: [place.lon, place.lat] },
        });
      }
    }
    source(map, "places").setData({
      type: "FeatureCollection",
      features: pinFeatures,
    });
    const ends: GeoJSON.Feature[] = [];
    if (data.origin) ends.push(endPoint(data.origin, "#f4efe6"));
    if (data.destination) ends.push(endPoint(data.destination, "#ffc56d"));
    source(map, "ends").setData({ type: "FeatureCollection", features: ends });

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fitKey = data.routes.map((route) => `${route.id}:${route.geometry.length}`).join("|");
    if (fitKey && fitKey !== fitted.current) {
      fitted.current = fitKey;
      const bounds = new maplibregl.LngLatBounds();
      for (const route of data.routes) {
        for (const coord of route.geometry) bounds.extend(coord);
      }
      map.fitBounds(bounds, { padding: 56, duration: reduce ? 0 : 650, maxZoom: 15 });
    } else if (!fitKey && data.origin) {
      const hereKey = `${data.origin.lat.toFixed(4)},${data.origin.lon.toFixed(4)}`;
      if (hereKey !== fitted.current) {
        fitted.current = hereKey;
        map.easeTo({
          center: [data.origin.lon, data.origin.lat],
          zoom: 13,
          duration: reduce ? 0 : 500,
        });
      }
    }
  }
}

function addEmpty(map: import("maplibre-gl").Map, id: string) {
  map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
}

function source(map: import("maplibre-gl").Map, id: string): GeoSource {
  return map.getSource(id) as unknown as GeoSource;
}

function endPoint(point: LatLon, color: string): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: { color },
    geometry: { type: "Point", coordinates: [point.lon, point.lat] },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char] ?? char;
  });
}
