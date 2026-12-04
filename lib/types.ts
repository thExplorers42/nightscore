export type Mode = "walk" | "drive";

export type PlaceKind =
  | "shop"
  | "pharmacy"
  | "hospital"
  | "clinic"
  | "police"
  | "fuel"
  | "transit"
  | "camera";

export interface LatLon {
  lat: number;
  lon: number;
}

export interface PlacePin {
  id: string;
  kind: PlaceKind;
  name: string;
  lat: number;
  lon: number;
  alwaysOpen: boolean;
}

export interface Factor {
  id: "spread" | "gap" | "help" | "roads" | "cameras";
  label: string;
  score: number;
  detail: string;
}

export interface NightScore {
  score: number;
  openCount: number;
  closedNearby: number;
  cameraCount: number;
  longestGapM: number;
  gapStartM: number;
  gapEndM: number;
  mainRoadShare: number;
  factors: Factor[];
}

export type RouteRole = "faster" | "safer" | "alternate";

export interface RoutePlan {
  id: string;
  role: RouteRole;
  durationS: number;
  distanceM: number;
  geometry: [number, number][];
  darkGap: [number, number][];
  places: PlacePin[];
  score: NightScore;
}

export interface PlanResult {
  mode: Mode;
  hour: number;
  minute: number;
  warning?: string;
  routes: RoutePlan[];
}

export interface GeocodeHit {
  label: string;
  lat: number;
  lon: number;
}
