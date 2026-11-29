/**
 * العمليات البنيوية على صفوف نموذج (كتل المحرر، مراجع النسخة) من زر الإرسال: ‎`add:<نوع>`‎ و`up:<n>`
 * و`down:<n>` و`remove:<n>`. ما لا يُعرف أو خرج عن الحدود يرجع الصفوف نفسها (لا تغيير).
 */
function swap<R>(rows: readonly R[], index: number, target: number): readonly R[] {
  const from = rows[index];
  const to = rows[target];
  if (from === undefined || to === undefined) {
    return rows;
  }
  const next = [...rows];
  next[index] = to;
  next[target] = from;
  return next;
}

function reorder<R>(rows: readonly R[], action: string, index: number): readonly R[] {
  switch (action) {
    case "up":
      return swap(rows, index, index - 1);
    case "down":
      return swap(rows, index, index + 1);
    case "remove":
      return rows.filter((_, at) => at !== index);
    default:
      return rows;
  }
}

/** `add` يصنع الصف الجديد من وسيطه، أو null إن لم يجز (نوع مجهول، الحد بلغ). */
export function rowOp<R>(
  rows: readonly R[],
  op: string,
  add: (argument: string) => R | null,
): readonly R[] {
  const [action = "", argument = ""] = op.split(":");
  if (action === "add") {
    const row = add(argument);
    return row === null ? rows : [...rows, row];
  }
  const index = Number(argument);
  const valid = Number.isInteger(index) && index >= 0 && index < rows.length;
  return valid ? reorder(rows, action, index) : rows;
}
