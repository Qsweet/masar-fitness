/** هل حوار «شاهد الفيديو» مفتوح؟ يقرؤه فيديو الخلفية ليتوقف خلفه: مكوّنان متجاوران في واجهة تُرسم على الخادم. */
let open = false;
const listeners = new Set<() => void>();

export function isVideoDialogOpen(): boolean {
  return open;
}

export function setVideoDialogOpen(next: boolean): void {
  if (next === open) {
    return;
  }
  open = next;
  listeners.forEach((notify) => {
    notify();
  });
}

export function onVideoDialogChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
