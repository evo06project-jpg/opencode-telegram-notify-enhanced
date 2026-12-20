/**
 * Files and images the agent produced in its newest message.
 *
 * Completion notifications expose a "📎 Files" button, and the same helper
 * sends artifacts automatically when `artifacts` is enabled. Both paths use
 * `lastAssistantContent` so the transcript is read only once per completion.
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppContext } from "./context.ts";
import { t } from "./i18n/index.ts";
import { rememberReplyTarget } from "./msgmap.ts";
import { extractFileParts, lastAssistantContent } from "./sessions.ts";
import type { V2MessagePart } from "./types.ts";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_SENT = 10;

/** Extensions that Telegram accepts as a photo (SVG would be a document). */
const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
};

/** File kinds worth sending when an answer links to them in Markdown. */
const LINKED_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|pdf|md|markdown|txt|csv|json|zip|patch|log|diff)$/i;

const MARKDOWN_LINK = /!?\[[^\]]*\]\(\s*<?([^)>\s]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;

function cleanName(value: string): string {
  const base = value.split(/[\\/]/).pop()?.trim();
  return base || value.trim() || "file";
}

function artifactName(part: V2MessagePart, raw: string): string {
  if (part.name) return cleanName(part.name);
  if (part.filename) return cleanName(part.filename);
  if (part.path) return cleanName(part.path);
  if (raw.startsWith("data:")) {
    const mime = raw.slice(5).split(/[;,]/, 1)[0] ?? "";
    const ext = mime.startsWith("image/") ? mime.slice(6) : "bin";
    return `file.${ext === "jpeg" ? "jpg" : ext}`;
  }
  const clean = raw.split(/[?#]/)[0] ?? "file";
  return cleanName(clean);
}

function readArtifact(raw: string): { data: Buffer; mime?: string } | undefined {
  if (raw.startsWith("data:")) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(raw);
    if (!match) return undefined;
    try {
      return {
        data: match[2]
          ? Buffer.from(match[3]!, "base64")
          : Buffer.from(decodeURIComponent(match[3]!), "utf8"),
        mime: match[1],
      };
    } catch {
      return undefined;
    }
  }
  if (raw.startsWith("file:")) {
    try {
      return { data: readFileSync(fileURLToPath(raw)) };
    } catch {
      return undefined;
    }
  }
  // An absolute local path (Windows or POSIX).
  if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("/")) {
    try {
      return { data: readFileSync(raw) };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** How many sendable files/images the last assistant message contains. */
export function countArtifacts(parts: V2MessagePart[]): number {
  return extractFileParts(parts).length;
}

/**
 * Local files and remote images the answer links to in Markdown, e.g.
 * `![chart](./chart.png)` or `[report](out/report.pdf)`. Parts already carry
 * real attachments; this covers answers that only mention a path.
 */
export function linkedArtifactPaths(text: string, limit: number = MAX_SENT): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const raw = (match[1] ?? "").replace(/^<|>$/g, "").trim();
    if (raw === "" || raw.startsWith("#")) continue;
    let target = raw;
    try {
      target = decodeURI(raw);
    } catch {
      // keep the raw target
    }
    if (/^https?:\/\//i.test(target)) {
      const clean = target.split(/[?#]/)[0]?.toLowerCase() ?? "";
      if (!IMAGE_MIME[path.extname(clean)]) continue;
    } else {
      // mailto:, data:, file: and friends are not Markdown file paths.
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      if (!LINKED_EXT.test(target)) continue;
    }
    if (!out.includes(target)) out.push(target);
    if (out.length >= limit) break;
  }
  return out;
}

/** Whether a "📎 Files" button is worth showing for this answer text. */
export function countLinkedArtifacts(text: string, limit: number = MAX_SENT): number {
  return linkedArtifactPaths(text, limit).length;
}

function sessionDir(ctx: AppContext, sessionID: string): string {
  const tracked = ctx.sessionDirs.get(sessionID);
  return tracked !== undefined && tracked !== "" ? tracked : ctx.root;
}

/**
 * Send files/images referenced by Markdown links in the answer. Relative paths
 * resolve against the session directory (or the root project as a fallback).
 * Returns how many messages were sent.
 */
export async function sendLinkedArtifacts(
  ctx: AppContext,
  sessionID: string,
  text: string,
  options: { limit?: number } = {}
): Promise<number> {
  const limit = Math.max(0, Math.min(options.limit ?? MAX_SENT, MAX_SENT));
  if (limit === 0) return 0;
  let sent = 0;
  for (const raw of linkedArtifactPaths(text, limit)) {
    const clean = raw.split(/[?#]/)[0] ?? raw;
    const name = clean.split(/[\\/]/).pop() || "file";
    const ext = path.extname(name).toLowerCase();
    const imageMime = IMAGE_MIME[ext];
    const caption = t(ctx.config.language, "artifactsCaption", { name });
    try {
      let messageId: number | undefined;
      if (/^https?:\/\//i.test(raw)) {
        messageId = await ctx.telegram.sendPhoto(raw, caption);
      } else {
        const file = path.isAbsolute(raw) ? raw : path.resolve(sessionDir(ctx, sessionID), raw);
        const stat = statSync(file);
        if (!stat.isFile() || stat.size === 0 || stat.size > MAX_FILE_BYTES) continue;
        const data = readFileSync(file);
        if (data.length === 0) continue;
        const mime = imageMime ?? "application/octet-stream";
        messageId = imageMime
          ? await ctx.telegram.sendPhotoUpload(data, name, mime, caption)
          : await ctx.telegram.sendDocumentUpload(data, name, mime, caption);
      }
      if (messageId === undefined) continue;
      rememberReplyTarget(ctx, messageId, sessionID);
      sent++;
    } catch (error) {
      ctx.logError(`linked artifact send failed (${name}): ${String(error)}`);
    }
  }
  return sent;
}

/**
 * Send up to ten files/images the turn produced (including screenshots shown
 * in tool output). Returns how many were sent, so a "📎 Files" tap can tell
 * the user when there is nothing to resend.
 */
export async function sendArtifacts(
  ctx: AppContext,
  sessionID: string,
  parts?: V2MessagePart[]
): Promise<number> {
  const content = parts ?? (await lastAssistantContent(ctx, sessionID)).artifacts;
  if (content.length === 0) return 0;
  let sent = 0;
  for (const part of content) {
    if (sent >= MAX_SENT) break;
    if (part.type !== "file" && part.type !== "image") continue;
    const raw = part.uri ?? part.url;
    if (typeof raw !== "string" || raw === "") continue;
    const name = artifactName(part, raw);
    const mime = part.mime ?? (part.type === "image" ? "image/png" : "application/octet-stream");
    const caption = t(ctx.config.language, "artifactsCaption", { name });
    try {
      let messageId: number | undefined;
      if (/^https?:\/\//i.test(raw)) {
        messageId = mime.startsWith("image/")
          ? await ctx.telegram.sendPhoto(raw, caption)
          : await ctx.telegram.sendDocument(raw, caption);
        rememberReplyTarget(ctx, messageId, sessionID);
        sent++;
        continue;
      }
      const file = readArtifact(raw);
      if (!file || file.data.length === 0 || file.data.length > MAX_FILE_BYTES) continue;
      const type = file.mime ?? mime;
      if (type.startsWith("image/")) {
        messageId = await ctx.telegram.sendPhotoUpload(file.data, name, type, caption);
      } else {
        messageId = await ctx.telegram.sendDocumentUpload(file.data, name, type, caption);
      }
      // Replying to an agent-produced file continues the same session too.
      rememberReplyTarget(ctx, messageId, sessionID);
      sent++;
    } catch (error) {
      ctx.logError(`artifact send failed (${name}): ${String(error)}`);
    }
  }
  return sent;
}
