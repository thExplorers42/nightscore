# Bugfix: the night map stayed black

## What happened

On a production build the route scores loaded, but the map canvas stayed black.

Two things were wrong. MapLibre's worker URL did not point at a file the browser could fetch, so the console said `Worker failed to load`. And `.map` was absolutely positioned inside a grid cell whose height collapsed, so the canvas had a height of 0. MapLibre's own stylesheet also sets the container to `position: relative`, which cancelled the absolute fill.

## Fix

`public/maplibre-gl-worker.mjs` is the library's worker bundle. `NightMap` calls `setWorkerUrl("/maplibre-gl-worker.mjs")` before it creates the map. The map element is `width: 100%; height: 100%` inside a column that is `100dvh` on a wide screen, and a resize observer calls `map.resize()`.

## Check

Open the app at desktop width, allow location, and pick a destination. The dark map, both route lines, the rose dark stretch, and the pins are visible. The console has no worker error.
