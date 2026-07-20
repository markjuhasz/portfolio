import { randomUUID } from "crypto";
import { createWriteStream } from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import archiver from "archiver";
import {
  openVikingMultipartRequestHeaders,
  openVikingRequestHeaders
} from "./openviking-endpoint.js";

export type OpenVikingFetchLike = (
  input: string | URL,
  init?: RequestInit
) => Promise<Response>;

function unwrapOpenVikingResult(json: unknown): unknown {
  if (json == null || typeof json !== "object") return json;
  const o = json as Record<string, unknown>;
  if ("result" in o && typeof o.result !== "undefined") return o.result;
  return json;
}

async function parseJsonResponse(res: Response, pathname: string): Promise<unknown> {
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`OpenViking ${pathname}: non-JSON (${res.status}): ${text.slice(0, 240)}`);
  }
  if (
    !res.ok ||
    (typeof json === "object" &&
      json !== null &&
      (json as Record<string, unknown>).status === "error")
  ) {
    throw new Error(`OpenViking ${pathname}: ${JSON.stringify(json)}`);
  }
  return json;
}

export async function zipOpenVikingStagingDirectory(absDir: string, destZipPath: string): Promise<void> {
  await fs.mkdir(path.dirname(destZipPath), { recursive: true });
  const output = createWriteStream(destZipPath);
  const archive = archiver("zip", { zlib: { level: 6 } });
  const done = new Promise<void>((resolve, reject) => {
    output.on("close", () => resolve());
    archive.on("error", reject);
    output.on("error", reject);
  });
  archive.pipe(output);
  archive.directory(absDir, false);
  await archive.finalize();
  await done;
}

/** Newer OpenViking builds return `temp_path` on the server; older ones return `temp_file_id`. */
export type TempUploadRef =
  | { kind: "temp_file_id"; value: string }
  | { kind: "temp_path"; value: string };

async function tempUploadZipFile(args: {
  baseUrl: string;
  fetchImpl: OpenVikingFetchLike;
  zipPath: string;
  zipFileName: string;
}): Promise<TempUploadRef> {
  const buf = await fs.readFile(args.zipPath);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buf)]), args.zipFileName);
  if (process.env.OPENVIKING_TEMP_UPLOAD_MODE?.trim() === "shared") {
    form.append("upload_mode", "shared");
  }
  const url = `${args.baseUrl.replace(/\/$/, "")}/api/v1/resources/temp_upload`;
  const res = await args.fetchImpl(url, {
    method: "POST",
    headers: openVikingMultipartRequestHeaders(),
    body: form
  });
  const json = await parseJsonResponse(res, "/api/v1/resources/temp_upload");
  const r = unwrapOpenVikingResult(json);
  if (typeof r === "object" && r !== null) {
    const o = r as Record<string, unknown>;
    if (typeof o.temp_file_id === "string" && o.temp_file_id.trim()) {
      return { kind: "temp_file_id", value: o.temp_file_id };
    }
    if (typeof o.temp_path === "string" && o.temp_path.trim()) {
      return { kind: "temp_path", value: o.temp_path };
    }
  }
  throw new Error(
    `OpenViking temp_upload: expected temp_file_id or temp_path in ${JSON.stringify(json)}`
  );
}

/**
 * Ingest a local directory into OpenViking over HTTP using the supported flow:
 * zip → `POST /api/v1/resources/temp_upload` → `POST /api/v1/resources` with `temp_file_id` + `to`.
 *
 * Raw HTTP servers reject direct filesystem `path` values from remote callers (e.g. worker in Docker
 * vs OpenViking in another container). This path works cross-container without shared staging mounts.
 */
export async function ingestLocalDirectoryToOpenVikingHttp(args: {
  baseUrl: string;
  fetchImpl: OpenVikingFetchLike;
  absDir: string;
  targetVikingUri: string;
  wait?: boolean;
}): Promise<string> {
  const wait = args.wait !== false;
  const zipPath = path.join(os.tmpdir(), `ux-ov-ingest-${randomUUID()}.zip`);
  try {
    await zipOpenVikingStagingDirectory(args.absDir, zipPath);
    const uploadRef = await tempUploadZipFile({
      baseUrl: args.baseUrl,
      fetchImpl: args.fetchImpl,
      zipPath,
      zipFileName: "staging.zip"
    });
    const resourceBody: Record<string, unknown> = {
      to: args.targetVikingUri,
      wait,
      preserve_structure: true
    };
    if (uploadRef.kind === "temp_file_id") {
      resourceBody.temp_file_id = uploadRef.value;
    } else {
      resourceBody.temp_path = uploadRef.value;
    }
    const url = `${args.baseUrl.replace(/\/$/, "")}/api/v1/resources`;
    const res = await args.fetchImpl(url, {
      method: "POST",
      headers: openVikingRequestHeaders(),
      body: JSON.stringify(resourceBody)
    });
    const json = await parseJsonResponse(res, "/api/v1/resources");
    const jObj = json as Record<string, unknown>;
    const r = unwrapOpenVikingResult(json) as Record<string, unknown> | string | number | boolean | null;
    const fromResult =
      typeof r === "object" && r !== null ? (r as Record<string, unknown>) : null;
    const root =
      typeof fromResult?.root_uri === "string"
        ? fromResult.root_uri
        : typeof fromResult?.rootUri === "string"
          ? fromResult.rootUri
          : typeof jObj.root_uri === "string"
            ? jObj.root_uri
            : args.targetVikingUri;
    const normalized = root.endsWith("/") ? root : `${root}/`;
    return normalized;
  } finally {
    await fs.rm(zipPath, { force: true }).catch(() => {});
  }
}
