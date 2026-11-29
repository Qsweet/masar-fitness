import type { Segment } from "@/content/blog/types";

/**
 * نص الفقرة في المحرر ↔ مقاطعها (القرار 121): الرابط يُكتب ‎[النص](الوجهة)‎ كما في Markdown، وكل ما
 * عداه نص عادي يُحفظ حرفًا بحرف (ومنه مسافة طرف المقطع بين النص والرابط). لا HTML: الوسم نص يُرسم مُهرَّبًا.
 */
const LINK = /\[([^[\]\n]+)\]\(([^()\s]+)\)/gu;

export function segmentsToText(segments: readonly Segment[]): string {
  return segments
    .map((segment) =>
      segment.type === "text" ? segment.text : `[${segment.text}](${segment.href})`,
    )
    .join("");
}

export function textToSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const start = match.index;
    if (start > last) {
      segments.push({ type: "text", text: text.slice(last, start) });
    }
    segments.push({ type: "link", text: match[1] ?? "", href: match[2] ?? "" });
    last = start + match[0].length;
  }
  if (last < text.length) {
    segments.push({ type: "text", text: text.slice(last) });
  }
  return segments;
}
