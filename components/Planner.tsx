"use client";

import { useEffect, useRef, useState } from "react";
import { NightMap } from "@/components/NightMap";
import { formatDuration, formatGap } from "@/lib/format";
import { PIN_COLOR, PIN_LABEL, routeColor } from "@/lib/palette";
import type { GeocodeHit, Mode, PlaceKind, PlanResult, RoutePlan } from "@/lib/types";

interface Point {
  label: string;
  lat: number;
  lon: number;
}

const KINDS = Object.keys(PIN_LABEL) as PlaceKind[];

export function Planner() {
  const opened = useRef(new Date());
  const [origin, setOrigin] = useState<Point | null>(null);
  const [destination, setDestination] = useState<Point | null>(null);
  const [originText, setOriginText] = useState("");
  const [destinationText, setDestinationText] = useState("");
  const [mode, setMode] = useState<Mode>("drive");
  const [hour, setHour] = useState(opened.current.getHours());
  const [minute, setMinute] = useState(opened.current.getMinutes());
  const [active, setActive] = useState<"origin" | "destination" | null>(null);
  const [suggestions, setSuggestions] = useState<GeocodeHit[]>([]);
  const [plan, setPlan] = useState<PlanResult | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [locateTick, setLocateTick] = useState(0);
  const suggestAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!navigator.geolocation) {
      setLocating(false);
      setError("This browser can't share a location. Type where you're starting.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (cancelled) return;
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        void (async () => {
          let label = "Your location";
          try {
            const response = await fetch(`/api/geocode?lat=${lat}&lon=${lon}`);
            const body = (await response.json()) as { label?: string };
            if (body.label) label = body.label;
          } catch {
            label = "Your location";
          }
          if (cancelled) return;
          setOrigin({ label, lat, lon });
          setOriginText(label);
          setLocating(false);
        })();
      },
      () => {
        if (cancelled) return;
        setLocating(false);
        setError("Location is off. Type where you're starting, then where you're going.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 20000 },
    );
    return () => {
      cancelled = true;
    };
  }, [locateTick]);

  useEffect(() => {
    if (!origin || !destination) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadPlan(controller.signal);
    }, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };

    async function loadPlan(signal: AbortSignal) {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({ origin, destination, mode, hour, minute }),
        });
        const body = (await response.json()) as PlanResult & { error?: string };
        if (!response.ok) throw new Error(body.error || "The streets didn't load.");
        setPlan(body);
        const preferred = body.routes.find((route) => route.role === "safer") ?? body.routes[0];
        setSelectedId(preferred?.id ?? null);
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setPlan(null);
        setError(reason instanceof Error ? reason.message : "The streets didn't load.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
  }, [origin, destination, mode, hour, minute, attempt]);

  useEffect(() => {
    const query = active === "origin" ? originText : active === "destination" ? destinationText : "";
    if (!active || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const handle = setTimeout(() => {
      suggestAbort.current?.abort();
      const controller = new AbortController();
      suggestAbort.current = controller;
      void fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((body: { results?: GeocodeHit[] }) => {
          if (!controller.signal.aborted) setSuggestions(body.results ?? []);
        })
        .catch(() => {
          if (!controller.signal.aborted) setSuggestions([]);
        });
    }, 280);
    return () => clearTimeout(handle);
  }, [active, originText, destinationText]);

  function choose(hit: GeocodeHit) {
    const point = { label: hit.label, lat: hit.lat, lon: hit.lon };
    if (active === "origin") {
      setOrigin(point);
      setOriginText(hit.label);
    } else if (active === "destination") {
      setDestination(point);
      setDestinationText(hit.label);
    }
    setActive(null);
    setSuggestions([]);
  }

  const clock = `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
  const routes = plan?.routes ?? [];
  const selected = routes.find((route) => route.id === selectedId) ?? routes[0];

  return (
    <div className="shell">
      <header className="search">
        <div className="brand">
          <h1 className="word">Nightscore</h1>
          <p className="tag">Tap a route. Its places light up.</p>
        </div>
        <div className="fields">
          <Field
            id="from"
            label="From"
            value={locating ? "Finding your location…" : originText}
            placeholder="Where you're starting"
            open={active === "origin"}
            suggestions={active === "origin" ? suggestions : []}
            onFocus={() => setActive("origin")}
            onBlur={() => {
              window.setTimeout(() => setActive((current) => (current === "origin" ? null : current)), 180);
            }}
            onChange={(value) => {
              setOriginText(value);
              setActive("origin");
            }}
            onPick={choose}
          />
          <Field
            id="to"
            label="To"
            value={destinationText}
            placeholder="Where you're going"
            open={active === "destination"}
            suggestions={active === "destination" ? suggestions : []}
            onFocus={() => setActive("destination")}
            onBlur={() => {
              window.setTimeout(() => setActive((current) => (current === "destination" ? null : current)), 180);
            }}
            onChange={(value) => {
              setDestinationText(value);
              setActive("destination");
            }}
            onPick={choose}
          />
        </div>
        <div className="controls">
          <div className="segment" role="group" aria-label="How you're travelling">
            <button type="button" aria-pressed={mode === "walk"} onClick={() => setMode("walk")}>
              Walk
            </button>
            <button type="button" aria-pressed={mode === "drive"} onClick={() => setMode("drive")}>
              Drive
            </button>
          </div>
          <input
            className="time"
            type="time"
            aria-label="Time you leave"
            value={clock}
            onChange={(event) => {
              const [nextHour, nextMinute] = event.target.value.split(":").map(Number);
              if (Number.isInteger(nextHour) && Number.isInteger(nextMinute)) {
                setHour(nextHour);
                setMinute(nextMinute);
              }
            }}
          />
          {!origin && !locating ? (
            <button
              className="ghost"
              type="button"
              onClick={() => {
                setLocating(true);
                setError(null);
                setLocateTick((value) => value + 1);
              }}
            >
              Locate me
            </button>
          ) : null}
        </div>
      </header>

      <NightMap
        routes={plan?.routes ?? []}
        selectedId={selectedId}
        origin={origin}
        destination={destination}
        loading={loading}
        onSelect={setSelectedId}
      />

      <section className="results" aria-live="polite">
        {error ? (
          <p className="error">
            {error}{" "}
            {origin && destination ? (
              <button className="retry" type="button" onClick={() => setAttempt((value) => value + 1)}>
                Try again
              </button>
            ) : null}
          </p>
        ) : null}
        {routes.length > 0 ? (
          <div className="cards">
            {routes.map((route, index) => (
              <RouteCard
                key={route.id}
                route={route}
                index={index}
                title={routeTitle(route, routes, index)}
                selected={route.id === selected?.id}
                onSelect={() => setSelectedId(route.id)}
              />
            ))}
          </div>
        ) : loading ? (
          <p className="loading">Finding routes</p>
        ) : null}
        {plan?.warning ? <p className="note">{plan.warning}</p> : null}
        <ul className="legend">
          {KINDS.map((kind) => (
            <li key={kind}>
              <i className="swatch" style={{ background: PIN_COLOR[kind] }} />
              {PIN_LABEL[kind]}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  placeholder,
  open,
  suggestions,
  onFocus,
  onBlur,
  onChange,
  onPick,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  open: boolean;
  suggestions: GeocodeHit[];
  onFocus: () => void;
  onBlur: () => void;
  onChange: (value: string) => void;
  onPick: (hit: GeocodeHit) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
      {open && suggestions.length > 0 ? (
        <ul className="suggest" role="listbox">
          {suggestions.map((hit) => (
            <li key={`${hit.lat},${hit.lon},${hit.label}`}>
              <button type="button" role="option" aria-selected={false} onClick={() => onPick(hit)}>
                {hit.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RouteCard({
  route,
  index,
  title,
  selected,
  onSelect,
}: {
  route: RoutePlan;
  index: number;
  title: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="card"
      aria-pressed={selected}
      onClick={onSelect}
      style={{ borderTopColor: routeColor(index) }}
    >
      <span className="role" style={{ color: routeColor(index) }}>
        {title}
      </span>
      <span className="mins">{formatDuration(route.durationS)}</span>
      <span className="score">{route.score.score}</span>
      <span className="stats">
        {route.score.openCount} open · {formatGap(route.score.longestGapM)}
      </span>
    </button>
  );
}

function routeTitle(route: RoutePlan, routes: RoutePlan[], index: number): string {
  const fastest = routes.reduce((best, item) => (item.durationS < best.durationS ? item : best));
  const safest = routes.reduce((best, item) => (item.score.score > best.score.score ? item : best));
  if (route.id === fastest.id && route.id === safest.id) return "Best";
  if (route.id === fastest.id) return "Fastest";
  if (route.id === safest.id) return "Safest";
  return `Route ${index + 1}`;
}
