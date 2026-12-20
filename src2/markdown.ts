/**
 * Minimal Markdown → Telegram-HTML renderer.
 *
 * Telegram accepts a small HTML subset (`b/i/u/s/code/pre/a/blockquote`), so
 * agent answers can keep their structure instead of showing raw `**` and `#`.
 * No dependencies; everything is escaped first and only our tags are added.
 *
 * The renderer produces self-contained blocks. Blocks are what pagination
 * packs into messages, which keeps `<pre>` and lists from being cut mid-tag.
 */

import { escapeHtml } from "./format.ts";
import type { Language } from "./config.ts";
import { t } from "./i18n/index.ts";

export interface MarkdownOptions {
  /** Wrap code lines at this width (Telegram scrolls wide `<pre>` on mobile). */
  codeWidth: number;
  /** Lines per `<pre>` block. */
  codeLines: number;
  /** Chunk long prose/list blocks at roughly this size before tagging. */
  maxBlockChars: number;
  /** Language for the "more lines" note. */
  language: Language;
}

const DEFAULTS: MarkdownOptions = {
  codeWidth: 42,
  codeLines: 38,
  maxBlockChars: 1_200,
  language: "en",
};

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const TOKEN = "\u0000";

/** Markdown → array of ready-to-send HTML blocks. */
export function markdownToBlocks(source: string, options: Partial<MarkdownOptions> = {}): string[] {
  const opts: MarkdownOptions = { ...DEFAULTS, ...options };
  const text = source
    .replace(/\r\n?/g, "\n")
    .replace(ANSI, "")
    .replace(/\u0000/g, "")
    .replace(/\t/g, "  ");
  const lines = text.split("\n");
  const blocks: string[] = [];
  let paragraph: string[] = [];
  let i = 0;

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    const joined = paragraph.join("\n").trim();
    paragraph = [];
    if (joined) blocks.push(...renderParagraph(joined, opts));
  };

  while (i < lines.length) {
    const line = lines[i]!;

    const fence = /^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_+#.-]*)\s*$/.exec(line);
    if (fence) {
      flushParagraph();
      const marker = fence[1]![0]!;
      const closing = new RegExp(`^\\s*${marker === "`" ? "`" : "~"}{3,}\\s*$`);
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !closing.test(lines[i]!)) {
        code.push(lines[i]!);
        i += 1;
      }
      i += 1; // closing fence (or EOF)
      blocks.push(...renderCode(code.join("\n"), fence[2] ?? "", opts));
      continue;
    }

    if (/^\s*$/.test(line)) {
      flushParagraph();
      i += 1;
      continue;
    }

    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      flushParagraph();
      const body = inline(heading[2] ?? "", opts);
      blocks.push(heading[1]!.length <= 2 ? `<b>${body}</b>` : `<b><i>${body}</i></b>`);
      i += 1;
      continue;
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      flushParagraph();
      blocks.push("<i>──────────</i>");
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      flushParagraph();
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!)) {
        quote.push(lines[i]!.replace(/^\s*>\s?/, ""));
        i += 1;
      }
      const rendered = quote.map((part) => inline(part, opts)).join("\n").trim();
      if (rendered) blocks.push(`<blockquote>${rendered}</blockquote>`);
      continue;
    }

    if (isTableStart(lines, i)) {
      flushParagraph();
      i = parseTable(lines, i, opts, blocks);
      continue;
    }

    if (/^(\s*)([-*+]|\d+[.)])\s+/.test(line)) {
      flushParagraph();
      i = parseList(lines, i, opts, blocks);
      continue;
    }

    paragraph.push(line);
    i += 1;
  }
  flushParagraph();

  return blocks.filter((block) => block.trim() !== "");
}

/** Convenience: the whole answer as one HTML string (not paginated). */
export function markdownToTelegramHtml(
  source: string,
  options: Partial<MarkdownOptions> = {}
): string {
  return markdownToBlocks(source, options).join("\n\n");
}

/**
 * Pack blocks into pages no longer than `maxChars`.
 *
 * Blocks are well-formed, so the normal path is pure packing. A pathological
 * single block is split at tag boundaries and the open tags are reopened.
 */
export function paginateBlocks(blocks: string[], maxChars: number): string[] {
  const limit = Math.max(400, maxChars);
  const pages: string[] = [];
  let current = "";

  const push = (): void => {
    if (current.trim() !== "") pages.push(current);
    current = "";
  };

  for (const block of blocks) {
    const parts = block.length > limit ? splitHtmlBlock(block, limit) : [block];
    for (const part of parts) {
      const candidate = current === "" ? part : `${current}\n\n${part}`;
      if (candidate.length > limit && current !== "") {
        push();
        current = part;
      } else {
        current = candidate;
      }
    }
  }
  push();
  return pages.length > 0 ? pages : [""];
}

/* --------------------------------- inline --------------------------------- */

function inline(text: string, opts: MarkdownOptions): string {
  const saved: string[] = [];
  const keep = (html: string): string => {
    saved.push(html);
    return `${TOKEN}${saved.length - 1}${TOKEN}`;
  };

  let work = escapeHtml(text);

  // Inline code first: its content must stay literal, and Telegram forbids
  // putting <code> inside <a> or <pre>.
  work = work.replace(/(`+)([\s\S]*?)\1/g, (_match, _ticks: string, body: string) =>
    keep(`<code>${body.trim()}</code>`)
  );

  // Images become links: Telegram cannot render remote Markdown images inline.
  work = work.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g,
    (_match, alt: string, url: string) =>
      keep(`<a href="${safeUrl(url)}">🖼 ${escapeHtml(alt.trim()) || "image"}</a>`)
  );

  // Links before emphasis so their URLs cannot be mangled by *_ passes.
  // Labels stay plain text: entities may not nest inside <a><code>.
  work = work.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|tg:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
    (_match, label: string, url: string) =>
      keep(
        `<a href="${safeUrl(url)}">${escapeHtml(
          label.replace(new RegExp(`${TOKEN}\\d+${TOKEN}`, "g"), "")
        )}</a>`
      )
  );

  work = work.replace(/~~([^~]+)~~/g, "<s>$1</s>");
  work = work.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  work = work.replace(/__([^_]+)__/g, "<b>$1</b>");
  work = work.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<i>$2</i>");
  work = work.replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<i>$2</i>");
  work = work.replace(/\|\|([^|]+)\|\|/g, '<span class="tg-spoiler">$1</span>');

  return work.replace(new RegExp(`${TOKEN}(\\d+)${TOKEN}`, "g"), (_match, index: string) => {
    return saved[Number(index)] ?? "";
  });
}

function safeUrl(url: string): string {
  const trimmed = url.replace(/"/g, "%22").replace(/</g, "%3C").replace(/>/g, "%3E");
  return /^(https?:|tg:|mailto:)/i.test(trimmed) ? trimmed : "#";
}

/* -------------------------------- paragraphs ------------------------------- */

function renderParagraph(text: string, opts: MarkdownOptions): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > opts.maxBlockChars) {
    let cut = rest.lastIndexOf("\n\n", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = rest.lastIndexOf(". ", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = rest.lastIndexOf("\n", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = rest.lastIndexOf(" ", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = opts.maxBlockChars;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);

  return chunks
    .filter((chunk) => chunk !== "")
    .map((chunk) => chunk.split("\n").map((line) => inline(line, opts)).join("\n"));
}

/* ---------------------------------- lists ---------------------------------- */

function parseList(
  lines: string[],
  start: number,
  opts: MarkdownOptions,
  blocks: string[]
): number {
  interface Item {
    level: number;
    marker: string;
    text: string;
    continuation: string[];
  }
  const items: Item[] = [];
  let baseIndent = -1;
  let i = start;

  while (i < lines.length) {
    const line = lines[i]!;
    if (/^\s*$/.test(line)) {
      const next = lines[i + 1];
      if (next !== undefined && (/^(\s*)([-*+]|\d+[.)])\s+/.test(next) || /^\s{2,}\S/.test(next))) {
        i += 1;
        continue;
      }
      break;
    }
    const match = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (!match) {
      const last = items.at(-1);
      if (last && /^\s{2,}\S/.test(line)) {
        last.continuation.push(line.trim());
        i += 1;
        continue;
      }
      break;
    }
    const indent = (match[1] ?? "").length;
    if (baseIndent < 0) baseIndent = indent;
    let marker = match[2]!;
    let body = match[3]!;
    const checkbox = /^\[([ xX])\]\s+(.*)$/.exec(body);
    if (checkbox) {
      marker = checkbox[1]!.toLowerCase() === "x" ? "☑" : "☐";
      body = checkbox[2]!;
    } else if (/^[-*+]$/.test(marker)) {
      marker = "•";
    }
    items.push({
      level: Math.max(0, Math.floor((indent - baseIndent) / 2)),
      marker,
      text: body,
      continuation: [],
    });
    i += 1;
  }

  let chunk: string[] = [];
  const flush = (): void => {
    if (chunk.length > 0) blocks.push(chunk.join("\n"));
    chunk = [];
  };

  for (const item of items) {
    const pad = "  ".repeat(item.level);
    const rendered = [`${pad}${item.marker} ${inline(item.text, opts)}`];
    for (const extra of item.continuation) {
      rendered.push(`${pad}  ${inline(extra, opts)}`);
    }
    const candidate = chunk.length > 0 ? `${chunk.join("\n")}\n${rendered.join("\n")}` : rendered.join("\n");
    if (candidate.length > opts.maxBlockChars || chunk.length >= 12) flush();
    chunk.push(rendered.join("\n"));
  }
  flush();
  return i;
}

/* --------------------------------- tables ---------------------------------- */

function splitRow(line: string): string[] {
  let body = line.trim();
  if (body.startsWith("|")) body = body.slice(1);
  if (body.endsWith("|")) body = body.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (char === "\\" && body[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

function isSeparatorRow(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-") && line.includes("|");
}

function isTableStart(lines: string[], index: number): boolean {
  const head = lines[index] ?? "";
  const next = lines[index + 1] ?? "";
  return head.includes("|") && isSeparatorRow(next) && splitRow(head).length > 1;
}

function parseTable(
  lines: string[],
  start: number,
  opts: MarkdownOptions,
  blocks: string[]
): number {
  const header = splitRow(lines[start]!);
  let i = start + 2;
  const rows: string[][] = [];
  while (i < lines.length && lines[i]!.includes("|") && !/^\s*$/.test(lines[i]!)) {
    rows.push(splitRow(lines[i]!));
    i += 1;
  }

  const plain = (cell: string): string =>
    cell
      .replace(/`+/g, "")
      .replace(/\*\*|__|~~|\|\|/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .trim();

  const widths = header.map((cell, column) =>
    Math.max(plain(cell).length, ...rows.map((row) => plain(row[column] ?? "").length))
  );
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + 3 * (widths.length - 1);
  const fits = totalWidth <= 38 && rows.length <= 20 && rows.every((row) => row.length === header.length);

  if (fits) {
    const pad = (value: string, width: number): string =>
      value + " ".repeat(Math.max(0, width - value.length));
    const render = (row: string[]): string =>
      row.map((cell, index) => pad(plain(cell), widths[index]!)).join(" | ").trimEnd();
    blocks.push(
      `<pre>${escapeHtml([render(header), ...rows.map(render)].join("\n"))}</pre>`
    );
    return i;
  }

  // Wide or irregular: readable rows that keep links and emphasis.
  const label = header.map((cell) => inline(cell, opts)).join(" · ");
  let chunk: string[] = [];
  const flush = (): void => {
    if (chunk.length > 0) {
      blocks.push([`<b>${label}</b>`, ...chunk].join("\n"));
    }
    chunk = [];
  };
  for (const row of rows) {
    const cells = row.map((cell) => inline(cell, opts));
    const line = `• ${cells.join(" · ")}`;
    if (chunk.join("\n").length + line.length > opts.maxBlockChars || chunk.length >= 12) flush();
    chunk.push(line);
  }
  flush();
  return i;
}

/* ---------------------------------- code ----------------------------------- */

function wrapCodeLine(line: string, width: number): string[] {
  if (line.length <= width) return [line];
  const indent = /^\s*/.exec(line)?.[0] ?? "";
  const continuation = `${indent.slice(0, 8)}  `;
  const out: string[] = [];
  let rest = line;
  let first = true;
  while (rest.length > width) {
    let cut = rest.lastIndexOf(" ", width);
    if (cut < width / 2) cut = width;
    out.push(first ? rest.slice(0, cut) : `${continuation}${rest.slice(0, cut)}`);
    rest = rest.slice(cut).replace(/^\s+/, "");
    first = false;
  }
  out.push(first ? rest : `${continuation}${rest}`);
  return out;
}

function renderCode(code: string, lang: string, opts: MarkdownOptions): string[] {
  const clean = code.replace(/\s+$/, "");
  if (clean.trim() === "") return [];

  const lines: string[] = [];
  for (const raw of clean.split("\n")) {
    lines.push(...wrapCodeLine(raw, opts.codeWidth));
  }

  const maxChunks = 3;
  const chunks: string[][] = [];
  for (let start = 0; start < lines.length; start += opts.codeLines) {
    chunks.push(lines.slice(start, start + opts.codeLines));
  }
  const shown = chunks.slice(0, maxChunks);
  const hidden = chunks.slice(maxChunks).reduce((sum, chunk) => sum + chunk.length, 0);
  const language = lang.toLowerCase().replace(/[^a-z0-9+#._-]/g, "");
  const open = language ? `<pre><code class="language-${language}">` : "<pre><code>";

  const blocks = shown.map((chunk) => `${open}${escapeHtml(chunk.join("\n"))}</code></pre>`);
  if (hidden > 0) {
    blocks.push(`<i>${t(opts.language, "answerCodeCut", { count: String(hidden) })}</i>`);
  }
  return blocks;
}

/** Short preview for completion notifications: first lines, inline formatting only. */
export function markdownPreview(source: string, maxChars: number, language: Language): string {
  const cleaned = source.replace(/\r\n?/g, "\n").replace(ANSI, "");
  const lines: string[] = [];
  for (const raw of cleaned.split("\n")) {
    let line = raw.trim();
    if (line === "" || /^(`{3,}|~{3,})/.test(line)) continue;
    if (/^([-*_])(?:\s*\1){2,}$/.test(line)) continue;
    // Table separator: meaningless without the table around it.
    if (/^\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-")) continue;
    if (line.startsWith("|") && line.endsWith("|") && line.length > 2) {
      line = line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim())
        .filter((cell) => cell !== "")
        .join(" · ");
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      line = `**${heading[1]!.replace(/\s*#*$/, "")}**`;
    } else {
      line = line.replace(/^>\s?/, "");
    }
    lines.push(line);
    if (lines.length >= 6) break;
  }
  if (lines.length === 0) return "";
  let text = lines.join("\n");
  if (text.length > maxChars) {
    text = `${text.slice(0, maxChars).replace(/\s+\S*$/, "")}…`;
  }
  const opts: MarkdownOptions = { ...DEFAULTS, language };
  return text.split("\n").map((line) => inline(line, opts)).join("\n");
}

/** Emergency fallback: strip our tags and decode entities for plain mode. */
export function htmlToPlain(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#\d+);/g, (_match, entity: string) => {
      if (entity === "amp") return "&";
      if (entity === "lt") return "<";
      if (entity === "gt") return ">";
      if (entity === "quot") return '"';
      return String.fromCodePoint(Number(entity.slice(1)));
    });
}

/* ------------------------------ html splitting ----------------------------- */

function tagName(tag: string): string {
  return /^<\s*\/?\s*([A-Za-z0-9-]+)/.exec(tag)?.[1] ?? "";
}

/**
 * Split an oversized, well-formed HTML block at the last newline/space that
 * fits, closing open tags and reopening them on the next fragment.
 */
export function splitHtmlBlock(block: string, limit: number): string[] {
  const out: string[] = [];
  let rest = block;

  while (rest.length > limit) {
    let open: string[] = [];
    let lastBreak = -1;
    let breakOpen: string[] = [];
    let i = 0;

    while (i < rest.length && i < limit) {
      if (rest[i] === "<") {
        const end = rest.indexOf(">", i);
        if (end === -1) break;
        const tag = rest.slice(i, end + 1);
        if (tag.startsWith("</")) {
          open = open.slice(0, -1);
        } else if (!tag.endsWith("/>") && tagName(tag) !== "br") {
          open = [...open, tag];
        }
        i = end + 1;
        continue;
      }
      if (rest[i] === "\n" || rest[i] === " ") {
        lastBreak = i;
        breakOpen = [...open];
      }
      i += 1;
    }

    if (lastBreak < 0) {
      // No whitespace to break on: cut between tags, never inside one.
      let cut = limit;
      const openBracket = rest.lastIndexOf("<", cut);
      if (openBracket > rest.lastIndexOf(">", cut)) cut = openBracket;
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut);
      continue;
    }

    const head = rest.slice(0, lastBreak);
    const close = breakOpen
      .slice()
      .reverse()
      .map((tag) => `</${tagName(tag)}>`)
      .join("");
    out.push(head + close);
    const reopen = breakOpen.join("");
    rest = `${reopen}${rest.slice(lastBreak).replace(/^\n/, "")}`;
  }

  out.push(rest);
  return out;
}
