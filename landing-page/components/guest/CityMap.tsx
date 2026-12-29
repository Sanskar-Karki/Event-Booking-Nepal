"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Maximize, MapPin, Minus, Plus } from "lucide-react";
import type { Map as MLMap, LngLatBoundsLike } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { VALLEY } from "@/lib/valley-geo";
import { CITIES, npr, type City, type Venue } from "@/lib/venues";

// Free OpenStreetMap vector tiles, no key needed. To use Google Maps instead, swap this component's map for theirs.
const STYLE = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/fiord" };
const INK = {
  light: { mask: "#FFFFFF", line: "#5C626B", pin: "#393E46", ring: "#FFFFFF" },
  dark: { mask: "#05070A", line: "#B4B8BE", pin: "#EEEEEE", ring: "#222831" },
};
const ACCENT = "#FFD369";
const ACCENT_DEEP = "#F2B630";
const LABEL_AT: Record<City, [number, number]> = { Kathmandu: [85.384, 27.782], Lalitpur: [85.335, 27.545], Bhaktapur: [85.468, 27.700] };

type Pick = City | "all";
type Theme = keyof typeof STYLE;

const ringOf = (c: City) => VALLEY.features.find((f) => f.properties.city === c)!.geometry.coordinates[0];
const boundsOf = (rings: [number, number][][]): LngLatBoundsLike => {
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
};
const VALLEY_BOUNDS = boundsOf(CITIES.map(ringOf));
const themeNow = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
const CLEAR = "rgba(242,182,48,0)";
const gradient = (p: number) => (p <= 0 ? ["step", ["line-progress"], CLEAR, 1, CLEAR] : ["step", ["line-progress"], ACCENT_DEEP, Math.min(p, 1), CLEAR]);

/**
 * The valley, to pick a city from. onChoose comes the moment a city is picked, onLeft when the map is gone.
 * calm: this person does not want things to move, so both come at once.
 */
export default function CityMap({ venues, onChoose, onLeft }: { venues: Venue[]; onChoose: (city: Pick, calm: boolean) => void; onLeft: () => void }) {
  const [hover, setHover] = useState<City | null>(null);
  const [leaving, setLeaving] = useState<Pick | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const hoverRef = useRef<City | null>(null);
  const progress = useRef<Record<City, number>>({ Kathmandu: 0, Lalitpur: 0, Bhaktapur: 0 });
  const raf = useRef(0);

  const stats = (c: City) => {
    const list = venues.filter((v) => v.city === c);
    return { n: list.length, from: list.length ? Math.min(...list.map((v) => v.pricePerPlate)) : 0 };
  };
  const padding = () => (window.innerWidth < 760
    ? { top: 24, bottom: Math.round(window.innerHeight * 0.58), left: 24, right: 24 }
    : { top: 64, bottom: 64, left: 80, right: 380 });

  // Draw the hovered district's outline along its border, and pull the others back.
  const animate = useCallback(() => {
    cancelAnimationFrame(raf.current);
    let last = performance.now();
    const tick = (now: number) => {
      const m = map.current;
      const dt = now - last; last = now;
      let moving = false;
      for (const c of CITIES) {
        const target = hoverRef.current === c ? 1 : 0;
        const cur = progress.current[c];
        if (cur === target) continue;
        const next = target ? Math.min(1, cur + dt / 700) : Math.max(0, cur - dt / 220);
        progress.current[c] = next;
        moving = true;
        if (m?.getLayer(`hl-${c}`)) m.setPaintProperty(`hl-${c}`, "line-gradient", gradient(1 - Math.pow(1 - next, 3)) as never);
      }
      if (moving) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    hoverRef.current = hover;
    const m = map.current;
    if (m?.getSource("districts")) {
      for (const c of CITIES) m.setFeatureState({ source: "districts", id: c }, { hover: hover === c, dim: !!hover && hover !== c });
      for (const v of venues) m.setFeatureState({ source: "pins", id: v.slug }, { on: hover === v.city });
    }
    animate();
  }, [hover, venues, animate]);

  const choose = (c: Pick) => {
    if (leaving) return;
    setLeaving(c);
    setHover(c === "all" ? null : c);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    onChoose(c, calm);
    if (calm) { onLeft(); return; }
    map.current?.fitBounds(c === "all" ? VALLEY_BOUNDS : boundsOf([ringOf(c)]), { padding: padding(), duration: 950, essential: true });
    window.setTimeout(onLeft, 1150);
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  // Build the map once; MapLibre is loaded only when the picker opens.
  useEffect(() => {
    let dead = false;
    let observer: MutationObserver | undefined;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
        if (dead || !box.current) return;
        const theme = themeNow();
        const m = new ml.Map({
          container: box.current,
          style: STYLE[theme],
          bounds: VALLEY_BOUNDS,
          fitBoundsOptions: { padding: padding() },
          maxBounds: [[84.3, 26.3], [86.4, 28.7]],
          minZoom: 8.5,
          maxZoom: 16,
          dragRotate: false,
          pitchWithRotate: false,
          attributionControl: { compact: true },
        });
        m.touchZoomRotate.disableRotation();
        map.current = m;

        const addLayers = () => {
          if (m.getSource("districts")) return;
          const t = themeNow();
          const ink = INK[t];
          // Quiet the base map: our city names replace its city labels, and the rest step back.
          const layers = m.getStyle().layers ?? [];
          const firstLabel = layers.find((l) => l.type === "symbol")?.id;
          for (const l of layers) {
            // Give the dark map some colour: green hills and parks, blue water.
            if (t === "dark" && l.type === "fill") {
              if (/wood|forest|park|grass|scrub|landcover|nature/.test(l.id)) { m.setPaintProperty(l.id, "fill-color", "#2F5D4A"); m.setPaintProperty(l.id, "fill-opacity", 0.55); }
              else if (/water/.test(l.id)) m.setPaintProperty(l.id, "fill-color", "#2A5A82");
            }
            if (t === "dark" && l.type === "line" && /waterway|river/.test(l.id)) m.setPaintProperty(l.id, "line-color", "#3E78A6");
            if (t === "dark" && l.type === "line" && /highway|road|motorway|trunk|primary/.test(l.id) && !/casing|tunnel/.test(l.id)) m.setPaintProperty(l.id, "line-color", "#8A7A52");
            if (l.type !== "symbol") continue;
            const place = window.innerWidth < 760 ? /(label|place)_/ : /(label|place)_(city|state|country|village|other)/;
            if (place.test(l.id)) m.setLayoutProperty(l.id, "visibility", "none");
            else m.setPaintProperty(l.id, "text-opacity", 0.6);
          }
          const world: [number, number][] = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
          m.addSource("mask", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [world, ...CITIES.map(ringOf)] } } });
          m.addSource("districts", { type: "geojson", data: VALLEY as never, promoteId: "city" });
          m.addSource("outlines", {
            type: "geojson",
            lineMetrics: true,
            data: { type: "FeatureCollection", features: CITIES.map((c) => ({ type: "Feature", properties: { city: c }, geometry: { type: "LineString", coordinates: ringOf(c) } })) },
          });
          m.addSource("pins", {
            type: "geojson",
            promoteId: "slug",
            data: { type: "FeatureCollection", features: venues.map((v) => ({ type: "Feature", properties: { slug: v.slug, city: v.city }, geometry: { type: "Point", coordinates: [v.geo.lng, v.geo.lat] } })) },
          });
          m.addLayer({ id: "mask", type: "fill", source: "mask", paint: { "fill-color": ink.mask, "fill-opacity": t === "dark" ? 0.35 : 0.4 } }, firstLabel);
          m.addLayer({
            id: "d-fill", type: "fill", source: "districts",
            paint: {
              "fill-color": ACCENT,
              "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.34, ["boolean", ["feature-state", "dim"], false], 0.02, 0.1],
              "fill-opacity-transition": { duration: 300 },
            },
          }, firstLabel);
          m.addLayer({ id: "d-line", type: "line", source: "districts", paint: { "line-color": ink.line, "line-width": 1.25, "line-opacity": 0.7 }, layout: { "line-join": "round" } }, firstLabel);
          for (const c of CITIES) {
            m.addLayer({
              id: `hl-${c}`, type: "line", source: "outlines", filter: ["==", ["get", "city"], c],
              layout: { "line-join": "round", "line-cap": "butt" },
              paint: { "line-width": 4, "line-gradient": gradient(progress.current[c]) as never },
            });
          }
          m.addLayer({
            id: "pin-halo", type: "circle", source: "pins",
            paint: { "circle-color": ACCENT, "circle-opacity": ["case", ["boolean", ["feature-state", "on"], false], 0.45, 0], "circle-radius": ["case", ["boolean", ["feature-state", "on"], false], 16, 6], "circle-radius-transition": { duration: 300 }, "circle-opacity-transition": { duration: 300 } },
          });
          m.addLayer({
            id: "pin", type: "circle", source: "pins",
            paint: {
              "circle-color": ["case", ["boolean", ["feature-state", "on"], false], ACCENT, ink.pin],
              "circle-radius": ["case", ["boolean", ["feature-state", "on"], false], 7, 5],
              "circle-stroke-color": ["case", ["boolean", ["feature-state", "on"], false], "#393E46", ink.ring],
              "circle-stroke-width": 2,
              "circle-radius-transition": { duration: 300 },
            },
          });
          // re-apply the current hover after a theme swap
          for (const c of CITIES) m.setFeatureState({ source: "districts", id: c }, { hover: hoverRef.current === c, dim: !!hoverRef.current && hoverRef.current !== c });
          for (const v of venues) m.setFeatureState({ source: "pins", id: v.slug }, { on: hoverRef.current === v.city });
        };
        m.on("style.load", addLayers);
        m.on("load", () => {
          if (dead) return;
          m.fitBounds(VALLEY_BOUNDS, { padding: padding(), duration: 0 });
          setReady(true);
        });
        m.on("error", (e) => { if (!m.loaded() && /style|webgl/i.test(String(e.error?.message))) setFailed(true); });

        m.on("mousemove", "d-fill", (e) => {
          const c = e.features?.[0]?.properties?.city as City | undefined;
          if (c && hoverRef.current !== c) setHover(c);
          m.getCanvas().style.cursor = "pointer";
        });
        m.on("mouseleave", "d-fill", () => { setHover(null); m.getCanvas().style.cursor = ""; });
        m.on("click", "d-fill", (e) => {
          const c = e.features?.[0]?.properties?.city as City | undefined;
          if (c) chooseRef.current(c);
        });

        // City names as HTML so they use the site's type and theme.
        for (const c of CITIES) {
          const el = document.createElement("div");
          el.className = "map-label";
          el.dataset.city = c;
          const n = venues.filter((v) => v.city === c).length;
          el.innerHTML = `<span class="map-label-name">${c}</span><span class="map-label-count">${n} ${n === 1 ? "venue" : "venues"}</span>`;
          new ml.Marker({ element: el }).setLngLat(LABEL_AT[c]).addTo(m);
        }

        // Follow the site's light and dark switch.
        let current = theme;
        observer = new MutationObserver(() => {
          const t = themeNow();
          if (t === current) return;
          current = t;
          m.setStyle(STYLE[t], { diff: false });
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      } catch {
        if (!dead) setFailed(true);
      }
    })();
    return () => {
      dead = true; observer?.disconnect(); cancelAnimationFrame(raf.current);
      // Tearing down WebGL is heavy: do it after the venues have finished animating in.
      const m = map.current; map.current = null;
      if (m) window.setTimeout(() => m.remove(), 1500);
    };
  }, [venues]);

  // Keep the HTML labels in step with hover.
  useEffect(() => {
    box.current?.querySelectorAll<HTMLElement>(".map-label").forEach((el) => {
      el.classList.toggle("is-on", el.dataset.city === hover);
      el.classList.toggle("is-dim", !!hover && el.dataset.city !== hover);
    });
  }, [hover, ready]);

  // The page behind it stands still and cannot be reached, and keeps the width it has with its scroll bar.
  useEffect(() => {
    const { body, documentElement: root } = document;
    const site = document.querySelector<HTMLElement>(".site");
    const bar = window.innerWidth - root.clientWidth;
    body.style.overflow = "hidden";
    body.style.paddingRight = bar ? `${bar}px` : "";
    if (site) site.inert = true;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") chooseRef.current("all"); };
    window.addEventListener("keydown", onKey);
    return () => {
      body.style.overflow = body.style.paddingRight = "";
      if (site) site.inert = false;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const zoom = (d: number) => map.current?.zoomTo(map.current.getZoom() + d, { duration: 250 });
  const fit = () => map.current?.fitBounds(VALLEY_BOUNDS, { padding: padding(), duration: 500 });

  // Rendered into <body> so no fading ancestor can trap it under the header.
  return createPortal(
    <div className={`city-overlay${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-labelledby="city-title">
      <div className={`city-stage${ready ? " is-ready" : ""}`}>
        <div ref={box} className="city-map" aria-label="Map of Kathmandu, Lalitpur and Bhaktapur" role="region" />
        {failed && <p className="city-fail">The map could not be loaded. Pick a city from the list</p>}

        <div className="city-panel" ref={panel} tabIndex={-1}>
          <h2 id="city-title" className="display-sm">Where is the celebration?</h2>
          <p className="muted small">Pick a city to see its venues. You can change it later under Where.</p>
          <ul className="city-list">
            {CITIES.map((c) => {
              const s = stats(c);
              return (
                <li key={c}>
                  <button
                    type="button"
                    className={`city-option${hover === c ? " is-hover" : ""}`}
                    onMouseEnter={() => setHover(c)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(c)}
                    onBlur={() => setHover(null)}
                    onClick={() => choose(c)}
                  >
                    <MapPin size={20} strokeWidth={1.5} aria-hidden />
                    <span>
                      <strong>{c}</strong>
                      <small>{s.n} {s.n === 1 ? "venue" : "venues"}{s.n > 0 && <>, from {npr(s.from)} a plate</>}</small>
                    </span>
                    <ArrowRight size={16} strokeWidth={1.5} aria-hidden className="city-go" />
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" className="city-option city-all" onClick={() => choose("all")}>
                <span>
                  <strong>Whole valley</strong>
                  <small>All {venues.length} venues</small>
                </span>
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden className="city-go" />
              </button>
            </li>
          </ul>
        </div>

        <div className="map-tools" role="group" aria-label="Map controls">
          <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => zoom(1)}><Plus size={16} strokeWidth={1.5} aria-hidden /></button>
          <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => zoom(-1)}><Minus size={16} strokeWidth={1.5} aria-hidden /></button>
          <button type="button" className="icon-btn" aria-label="Show the whole valley" onClick={fit}><Maximize size={16} strokeWidth={1.5} aria-hidden /></button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
