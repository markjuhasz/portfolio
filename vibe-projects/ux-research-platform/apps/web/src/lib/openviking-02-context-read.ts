import {
  openVikingContentReadResilient,
  openVikingFsLs,
  type OpenVikingFsEntry,
  type OpenVikingHttpOpts
} from "@web/lib/openviking-chat";

/** Max combined markdown bytes returned for all context files in one response. */
const MAX_CONTEXT_BODY_CHARS = 500_000;

/** Real context documents under a pack (excludes `.overview.md`, `.abstract.md`, etc.). */
export function isConcreteContextMarkdownFile(fileName: string): boolean {
  return /\.md$/i.test(fileName) && !fileName.startsWith(".");
}

export type OpenViking02ContextReadResult = {
  readerHeader: string;
  fullText: string;
};

function vikingJoinDirFile(packDirUri: string, fileName: string): string {
  const base = packDirUri.replace(/\/?$/, "/");
  return `${base}${fileName}`;
}

/**
 * Paths like `.../02_context/02_context_1.md`, `.../02_context/.abstract.md`, or nested
 * `.../02_context/Session_<id>/Session_<id>_1.md` (interview / workflow packs).
 */
export function parseOpenViking02ContextPath(requestedUri: string): {
  packDirUri: string;
  fileName: string;
} | null {
  const u = requestedUri.trim().replace(/\\/g, "/");
  const m = u.match(/^(.*\/02_context\/)(.+)$/i);
  if (!m?.[1] || !m[2]) return null;
  const base = m[1];
  const rest = m[2];
  const segments = rest.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.length === 1) {
    return { packDirUri: base, fileName: segments[0] };
  }
  const fileName = segments[segments.length - 1]!;
  const dirRel = segments.slice(0, -1).join("/");
  return { packDirUri: `${base}${dirRel}/`, fileName };
}

/** Everything under `## Detailed Description` until the next H2 (`## ` not `###`). */
export function extractDetailedDescriptionAll(overviewMd: string): string {
  const text = overviewMd.replace(/\r\n/g, "\n");
  const startM = text.match(/^##\s+Detailed Description\s*\n/im);
  if (!startM || startM.index === undefined) return "";
  const from = startM.index + startM[0].length;
  const tail = text.slice(from);
  const endRel = tail.search(/^##\s+/m);
  const block = endRel < 0 ? tail : tail.slice(0, endRel);
  return block.trim();
}

/**
 * Subsection for `fileBasename` inside Detailed Description.
 * Headings may repeat the filename (e.g. `### Foo.md Foo.md`); match any `###` line that contains the basename.
 */
export function extractDetailedDescriptionForFile(
  overviewMd: string,
  fileBasename: string
): string {
  const section = extractDetailedDescriptionAll(overviewMd);
  const lines = section.split("\n");
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("###") && t.includes(fileBasename)) {
      start = i + 1;
      break;
    }
  }
  if (start < 0) return "";
  const out: string[] = [];
  for (let i = start; i < lines.length; i++) {
    if (/^###\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join("\n").trim();
}

function sortContextFiles(entries: OpenVikingFsEntry[]): OpenVikingFsEntry[] {
  return entries
    .filter(e => !e.isDir && e.name && isConcreteContextMarkdownFile(e.name))
    .sort((a, b) =>
      String(a.name).localeCompare(String(b.name), undefined, { numeric: true })
    );
}

/**
 * For sources under `02_context/`, use `.overview.md` (Detailed Description) as the reader
 * header and concatenate all `02_context_*.md` L2 reads as the body (not `.abstract.md` alone).
 */
export async function readOpenViking02ContextPack(
  requestedUri: string,
  httpOpts?: OpenVikingHttpOpts
): Promise<OpenViking02ContextReadResult | null> {
  const parsed = parseOpenViking02ContextPath(requestedUri);
  if (!parsed) return null;

  const { packDirUri, fileName } = parsed;
  const overviewUri = vikingJoinDirFile(packDirUri, ".overview.md");

  let overviewText = "";
  try {
    overviewText = await openVikingContentReadResilient(overviewUri, httpOpts);
  } catch {
    overviewText = "";
  }

  const isSingleConcreteDoc = isConcreteContextMarkdownFile(fileName);
  let bodyUris: string[] = [];

  if (isSingleConcreteDoc) {
    bodyUris = [requestedUri.trim()];
  } else {
    try {
      const listed = sortContextFiles(await openVikingFsLs(packDirUri, httpOpts));
      bodyUris = listed
        .map(e =>
          typeof e.uri === "string" && e.uri.length > 0
            ? e.uri
            : e.name
              ? vikingJoinDirFile(packDirUri, e.name)
              : ""
        )
        .filter(Boolean);
    } catch {
      bodyUris = [];
    }
    if (bodyUris.length === 0) {
      bodyUris = [requestedUri.trim()];
    }
  }

  const parts: string[] = [];
  let total = 0;
  for (const uri of bodyUris) {
    try {
      const chunk = await openVikingContentReadResilient(uri, httpOpts);
      const normalized = chunk.replace(/\r\n/g, "\n");
      const sep = parts.length > 0 ? "\n\n---\n\n" : "";
      const next = sep + normalized;
      if (total + next.length > MAX_CONTEXT_BODY_CHARS) {
        const rest = MAX_CONTEXT_BODY_CHARS - total - sep.length;
        if (rest > 0) parts.push(sep + normalized.slice(0, rest));
        parts.push("\n\n[… truncated …]");
        break;
      }
      parts.push(next);
      total += next.length;
    } catch {
      continue;
    }
  }
  const fullText = parts.join("");

  let readerHeader = "";
  if (isSingleConcreteDoc) {
    readerHeader =
      extractDetailedDescriptionForFile(overviewText, fileName) ||
      extractDetailedDescriptionAll(overviewText);
  } else {
    readerHeader = extractDetailedDescriptionAll(overviewText);
  }

  return {
    readerHeader: readerHeader.trim(),
    fullText: fullText.trim()
  };
}

const MAX_HOVER_DESCRIPTION_CHARS = 2500;

/**
 * Snippet for citation hover / list preview: same “Detailed Description” text as the source drawer header.
 * Caches `.overview.md` reads per pack directory for one chat request.
 */
export async function openViking02ContextHoverDescription(
  requestedUri: string,
  overviewCache: Map<string, string>,
  httpOpts?: OpenVikingHttpOpts
): Promise<string | null> {
  const parsed = parseOpenViking02ContextPath(requestedUri);
  if (!parsed) return null;
  const overviewUri = vikingJoinDirFile(parsed.packDirUri, ".overview.md");
  let overview = overviewCache.get(overviewUri);
  if (overview === undefined) {
    try {
      overview = (await openVikingContentReadResilient(overviewUri, httpOpts)).replace(
        /\r\n/g,
        "\n"
      );
    } catch {
      overview = "";
    }
    overviewCache.set(overviewUri, overview);
  }
  if (!overview) return null;
  const singleDoc = isConcreteContextMarkdownFile(parsed.fileName);
  const block = singleDoc
    ? extractDetailedDescriptionForFile(overview, parsed.fileName) ||
      extractDetailedDescriptionAll(overview)
    : extractDetailedDescriptionAll(overview);
  const t = block.replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.slice(0, MAX_HOVER_DESCRIPTION_CHARS);
}
