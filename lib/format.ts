export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatGap(meters: number): string {
  if (meters < 80) return "No real dark gap";
  if (meters < 950) return `${Math.round(meters / 10) * 10} m dark`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km dark`;
}

export function formatKm(meters: number): string {
  if (meters < 950) return `${Math.max(50, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

export function formatClock(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? "a.m." : "p.m.";
  const mm = minute.toString().padStart(2, "0");
  return `${h12}:${mm} ${suffix}`;
}

export function tradeoffLine(input: {
  fasterMin: number;
  otherMin: number;
  fasterScore: number;
  otherScore: number;
  otherOpen: number;
  otherMainShare: number;
  sameRoute: boolean;
}): string {
  if (input.sameRoute) {
    return "Only one reasonable route came back. The night score is for that road.";
  }
  const extra = input.otherMin - input.fasterMin;
  const gain = input.otherScore - input.fasterScore;
  if (extra <= 0 && gain >= 0) {
    return "The higher night score is also the faster one.";
  }
  if (gain <= 0) {
    const mins = Math.abs(extra);
    return mins <= 1
      ? "The other route is about as quick, and it does not score higher."
      : `The other route takes ${mins} min longer without a higher night score.`;
  }
  const time =
    extra <= 1 ? "about a minute longer" : `${extra} minutes longer`;
  const places =
    input.otherOpen === 0
      ? "no places are open along it"
      : input.otherOpen === 1
        ? "1 place is open along it"
        : `${input.otherOpen} places are open along it`;
  const roads =
    input.otherMainShare >= 0.62 ? ", mostly on main roads" : "";
  return `${time[0].toUpperCase()}${time.slice(1)}. ${places[0].toUpperCase()}${places.slice(1)}${roads}.`;
}
