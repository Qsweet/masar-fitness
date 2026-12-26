import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..", "..");
const SOURCE_FILE = /\.tsx?$/u;
const CLIENT_DIRECTIVE = /^\s*"use client";/u;
/** استيراد قيمة (لا `import type`) للقاموس كاملًا: الفهرس أو ملف لغة بأكملها. */
const FULL_DICTIONARY = /^import (?!type\b)[^;]*from "@\/i18n\/dictionaries(?:\/(?:ar|en))?";/mu;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return SOURCE_FILE.test(entry.name) ? [path] : [];
  });
}

/**
 * ما يستورده مكوّن العميل ينزل إلى متصفح الزائر. استيراد القاموس كاملًا من صفحتي العطل حمّل نصوص الموقع
 * باللغتين مع كل صفحة (نحو 78 كيلوبايت). مكوّن العميل يستقبل نصوصه خصائص من الخادم، أو يستورد ملفًا صغيرًا
 * مخصصًا مثل `i18n/system-copy.ts`.
 */
describe("القاموس الكامل لا يدخل حزمة العميل", () => {
  it("لا مكوّن عميل يستورد القاموس كاملًا كقيمة", () => {
    const offenders = sourceFiles(SRC)
      .filter((path) => {
        const source = readFileSync(path, "utf8");
        return CLIENT_DIRECTIVE.test(source) && FULL_DICTIONARY.test(source);
      })
      .map((path) => relative(SRC, path));
    expect(offenders).toEqual([]);
  });
});
