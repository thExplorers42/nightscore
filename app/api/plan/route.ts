import { NextResponse } from "next/server";
import { PlanError, planTrip } from "@/lib/plan";
import type { Mode } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: {
    origin?: { lat?: number; lon?: number; label?: string };
    destination?: { lat?: number; lon?: number; label?: string };
    mode?: Mode;
    hour?: number;
    minute?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send a trip as JSON." }, { status: 400 });
  }

  try {
    const result = await planTrip({
      origin: {
        lat: Number(body.origin?.lat),
        lon: Number(body.origin?.lon),
        label: body.origin?.label,
      },
      destination: {
        lat: Number(body.destination?.lat),
        lon: Number(body.destination?.lon),
        label: body.destination?.label,
      },
      mode: body.mode === "walk" ? "walk" : body.mode === "drive" ? "drive" : "drive",
      hour: Number(body.hour),
      minute: Number(body.minute ?? 0),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PlanError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json(
      { error: "Something went wrong while reading the streets." },
      { status: 500 },
    );
  }
}
