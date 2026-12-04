import type { PlaceKind } from "./types";

export const PIN_COLOR: Record<PlaceKind, string> = {
  shop: "#e2a53a",
  pharmacy: "#3dbe8a",
  hospital: "#ef6d6d",
  clinic: "#f0a3a0",
  police: "#7aa2ff",
  fuel: "#f08a3c",
  transit: "#c084fc",
  camera: "#7ee7f7",
};

export const PIN_LABEL: Record<PlaceKind, string> = {
  shop: "Shop",
  pharmacy: "Pharmacy",
  hospital: "Hospital",
  clinic: "Clinic",
  police: "Police",
  fuel: "Fuel",
  transit: "Transit",
  camera: "Camera",
};

export const ROUTE_COLORS = ["#8eb4e8", "#ffc56d", "#7dcea0", "#e08ad4", "#f0a06a", "#7ee0f0"];

export function routeColor(index: number): string {
  return ROUTE_COLORS[index % ROUTE_COLORS.length];
}
