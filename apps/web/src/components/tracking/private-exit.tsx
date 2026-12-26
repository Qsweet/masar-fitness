"use client";

import { useEffect } from "react";
import { guardPrivateExit } from "./private-links";

/** في مستند حُمّل بلا قياس: رابط يخرج من صفحة خاصة إلى صفحة عامة يُفتح صفحةً كاملة (القرار 182). */
export function PrivateExit() {
  useEffect(() => guardPrivateExit(), []);
  return null;
}
