import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";

/** رسم مكوّن في jsdom والضغط على أزراره، لاختبارات `*.dom.test.ts`. */
let root: Root | null = null;

/** أخطاء أفلتت من المكوّن: كل اختبار يؤكد أنها فارغة. */
export const uncaught: unknown[] = [];

export async function show(node: ReactNode): Promise<HTMLElement> {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box, { onUncaughtError: (error) => uncaught.push(error) });
  await act(async () => {
    root?.render(node);
    await Promise.resolve();
  });
  return box;
}

export function cleanUp(): void {
  act(() => {
    root?.unmount();
  });
  root = null;
  uncaught.length = 0;
  document.body.innerHTML = "";
  window.localStorage.clear();
  vi.clearAllMocks();
}

export function button(box: HTMLElement, label: string): HTMLButtonElement {
  const found = [...box.querySelectorAll("button")].find((item) =>
    item.textContent.includes(label),
  );
  if (!found) throw new Error(`no button: ${label}`);
  return found;
}

/** يضغط كالمستخدم (بتركيز) ثم ينتظر ما أطلقه الضغط. */
export async function press(target: HTMLElement): Promise<void> {
  await act(async () => {
    target.focus();
    target.click();
    await Promise.resolve();
  });
}

export function alertText(box: HTMLElement): string | null {
  return box.querySelector('[role="alert"]')?.textContent ?? null;
}

/** رد يتحكم الاختبار بوقته. */
export function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return {
    promise,
    resolve: (value: T) =>
      act(async () => {
        resolve(value);
        await promise;
      }),
  };
}
