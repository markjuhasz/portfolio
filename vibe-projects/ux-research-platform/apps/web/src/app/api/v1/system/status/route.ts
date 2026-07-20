import { NextResponse } from "next/server";

import { probeSystemStatus } from "@web/lib/system-status-probes";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const body = await probeSystemStatus();
    return NextResponse.json(body);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        checks: {
          database: {
            ok: false,
            error: e instanceof Error ? e.message : "status probe failed"
          },
          worker: { ok: false, error: "probe not run" },
          ollama: { ok: false, skipped: true, detail: "Not configured" },
          cloud: { ok: false, skipped: false, detail: "Not configured" },
          google: { ok: false, skipped: false, detail: "Not configured" },
          openviking: { ok: false, skipped: true, detail: "Disabled" }
        }
      },
      { status: 200 }
    );
  }
}
