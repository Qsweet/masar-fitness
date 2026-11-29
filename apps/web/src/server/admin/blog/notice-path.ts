/** رابط بتنبيه النجاح (`?done=`)، ولو كان فيه استعلام قبله (‎?lang=en‎). */
export function withNotice(path: string, notice: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}done=${notice}`;
}
