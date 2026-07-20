import { randomUUID } from "crypto";
import { createWriteStream } from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import archiver from "archiver";
import { openVikingMultipartRequestHeaders, openVikingRequestHeaders } from "./openviking-endpoint.js";
function unwrapOpenVikingResult(json) {
    if (json == null || typeof json !== "object")
        return json;
    const o = json;
    if ("result" in o && typeof o.result !== "undefined")
        return o.result;
    return json;
}
async function parseJsonResponse(res, pathname) {
    const text = await res.text();
    let json;
    try {
        json = text ? JSON.parse(text) : {};
    }
    catch {
        throw new Error(`OpenViking ${pathname}: non-JSON (${res.status}): ${text.slice(0, 240)}`);
    }
    if (!res.ok ||
        (typeof json === "object" &&
            json !== null &&
            json.status === "error")) {
        throw new Error(`OpenViking ${pathname}: ${JSON.stringify(json)}`);
    }
    return json;
}
export async function zipOpenVikingStagingDirectory(absDir, destZipPath) {
    await fs.mkdir(path.dirname(destZipPath), { recursive: true });
    const output = createWriteStream(destZipPath);
    const archive = archiver("zip", { zlib: { level: 6 } });
    const done = new Promise((resolve, reject) => {
        output.on("close", () => resolve());
        archive.on("error", reject);
        output.on("error", reject);
    });
    archive.pipe(output);
    archive.directory(absDir, false);
    await archive.finalize();
    await done;
}
async function tempUploadZipFile(args) {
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
    const id = typeof r === "object" && r !== null && typeof r.temp_file_id === "string"
        ? r.temp_file_id
        : undefined;
    if (!id) {
        throw new Error(`OpenViking temp_upload: missing temp_file_id in ${JSON.stringify(json)}`);
    }
    return id;
}
/**
 * Ingest a local directory into OpenViking over HTTP using the supported flow:
 * zip → `POST /api/v1/resources/temp_upload` → `POST /api/v1/resources` with `temp_file_id` + `to`.
 *
 * Raw HTTP servers reject direct filesystem `path` values from remote callers (e.g. worker in Docker
 * vs OpenViking in another container). This path works cross-container without shared staging mounts.
 */
export async function ingestLocalDirectoryToOpenVikingHttp(args) {
    const wait = args.wait !== false;
    const zipPath = path.join(os.tmpdir(), `ux-ov-ingest-${randomUUID()}.zip`);
    try {
        await zipOpenVikingStagingDirectory(args.absDir, zipPath);
        const tempFileId = await tempUploadZipFile({
            baseUrl: args.baseUrl,
            fetchImpl: args.fetchImpl,
            zipPath,
            zipFileName: "staging.zip"
        });
        const url = `${args.baseUrl.replace(/\/$/, "")}/api/v1/resources`;
        const res = await args.fetchImpl(url, {
            method: "POST",
            headers: openVikingRequestHeaders(),
            body: JSON.stringify({
                temp_file_id: tempFileId,
                to: args.targetVikingUri,
                wait,
                preserve_structure: true
            })
        });
        const json = await parseJsonResponse(res, "/api/v1/resources");
        const jObj = json;
        const r = unwrapOpenVikingResult(json);
        const fromResult = typeof r === "object" && r !== null ? r : null;
        const root = typeof fromResult?.root_uri === "string"
            ? fromResult.root_uri
            : typeof fromResult?.rootUri === "string"
                ? fromResult.rootUri
                : typeof jObj.root_uri === "string"
                    ? jObj.root_uri
                    : args.targetVikingUri;
        const normalized = root.endsWith("/") ? root : `${root}/`;
        return normalized;
    }
    finally {
        await fs.rm(zipPath, { force: true }).catch(() => { });
    }
}
