import type { PlaceKind } from "./types";

const HIGHWAYS = new Set([
  "motorway",
  "trunk",
  "primary",
  "secondary",
  "tertiary",
  "unclassified",
  "residential",
  "living_street",
  "service",
  "pedestrian",
  "footway",
  "path",
  "cycleway",
  "track",
]);

export function classifyTags(tags: Record<string, string> | undefined): PlaceKind | "road" | null {
  if (!tags) return null;
  if (tags.highway === "speed_camera") return null;
  if (tags.man_made === "surveillance") return "camera";
  if (!tags.highway && tags.surveillance && tags.surveillance !== "no") return "camera";
  if (tags.amenity === "pharmacy") return "pharmacy";
  if (tags.amenity === "hospital") return "hospital";
  if (tags.amenity === "clinic" || tags.amenity === "doctors") return "clinic";
  if (tags.amenity === "police") return "police";
  if (tags.amenity === "fuel") return "fuel";
  if (tags.shop) return "shop";
  if (
    tags.highway === "bus_stop" ||
    tags.amenity === "bus_station" ||
    tags.public_transport === "station" ||
    tags.public_transport === "stop_position" ||
    tags.railway === "station" ||
    tags.railway === "halt" ||
    tags.railway === "tram_stop" ||
    tags.railway === "subway_entrance"
  ) {
    return "transit";
  }
  if (tags.highway && HIGHWAYS.has(tags.highway.replace(/_link$/, ""))) return "road";
  return null;
}

export function placeName(tags: Record<string, string> | undefined, kind: PlaceKind): string {
  const named = tags?.name || tags?.brand || tags?.operator;
  if (named) return named;
  switch (kind) {
    case "pharmacy":
      return "Pharmacy";
    case "hospital":
      return "Hospital";
    case "clinic":
      return "Clinic";
    case "police":
      return "Police";
    case "fuel":
      return "Fuel";
    case "transit":
      return "Transit";
    case "camera":
      return "Public camera";
    default:
      return "Shop";
  }
}

export function litTag(tags: Record<string, string> | undefined): boolean | null {
  if (!tags?.lit) return null;
  if (tags.lit === "yes") return true;
  if (tags.lit === "no") return false;
  return null;
}
