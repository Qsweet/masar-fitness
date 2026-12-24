import { beforeEach, expect, it, vi } from "vitest";
import { createPoseDetector, listVideoInputDevices, openCameraStream } from "./form-scan-vision";
import { connectCamera, stopCamera, type CameraRuntime } from "./scan-camera";

vi.mock("./form-scan-vision", () => ({
  openCameraStream: vi.fn(),
  listVideoInputDevices: vi.fn(() => Promise.resolve([])),
  createPoseDetector: vi.fn(),
}));

function fixture() {
  const rt: CameraRuntime = { cameraRequest: null, stream: null, detector: null };
  const stop = vi.fn();
  const stream = {
    getTracks: () => [{ stop }],
    getVideoTracks: () => [],
  } as unknown as MediaStream;
  const play = vi.fn<() => Promise<void>>(() => Promise.resolve());
  const options = {
    video: { play } as unknown as HTMLVideoElement,
    facingMode: "user" as const,
    onDevices: vi.fn(),
    onActive: vi.fn(),
    setLoading: vi.fn(),
  };
  return { rt, stream, stop, play, options };
}

it("يوقف البث إذا وصل إذن الكاميرا بعد مغادرة الفحص", async () => {
  const { rt, stream, stop, options } = fixture();
  vi.mocked(openCameraStream).mockResolvedValueOnce(stream);
  const pending = connectCamera(rt, options, vi.fn());
  stopCamera(rt);
  expect(await pending).toBeNull();
  expect(stop).toHaveBeenCalledOnce();
  expect(rt.stream).toBeNull();
  expect(listVideoInputDevices).not.toHaveBeenCalled();
  expect(options.onActive).not.toHaveBeenCalled();
});

it("يغلق محرك الرؤية إذا انتهت الجلسة أثناء تحميله", async () => {
  const { rt, stream, stop, options } = fixture();
  vi.mocked(openCameraStream).mockResolvedValueOnce(stream);
  const close = vi.fn();
  vi.mocked(createPoseDetector).mockImplementationOnce(() => {
    stopCamera(rt);
    return Promise.resolve({ close, detectForVideo: () => null });
  });
  expect(await connectCamera(rt, options, vi.fn())).toBeNull();
  expect(close).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
  expect(rt.detector).toBeNull();
});

/** وعد يُحسم من الاختبار: يرتّب وصول إذن الكاميرا بين طلبين. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

const DETECTOR = { close: vi.fn(), detectForVideo: () => null };

beforeEach(() => {
  vi.mocked(openCameraStream).mockReset();
  vi.mocked(createPoseDetector).mockReset();
  DETECTOR.close.mockReset();
});

it("بدء ثم إيقاف ثم بدء: الإذن القديم المتأخر يُطفأ بثه والجلسة الجديدة تبقى حية", async () => {
  const first = fixture();
  const second = fixture();
  const { rt } = second;
  const firstGrant = deferred<MediaStream>();
  const secondGrant = deferred<MediaStream>();
  vi.mocked(openCameraStream)
    .mockReturnValueOnce(firstGrant.promise)
    .mockReturnValueOnce(secondGrant.promise);
  vi.mocked(createPoseDetector).mockResolvedValue(DETECTOR);
  const stale = connectCamera(rt, first.options, vi.fn());
  stopCamera(rt);
  const live = connectCamera(rt, second.options, vi.fn());
  secondGrant.resolve(second.stream);
  expect(await live).toBe(DETECTOR);
  firstGrant.resolve(first.stream);
  expect(await stale).toBeNull();
  expect(first.stop).toHaveBeenCalledOnce();
  expect(second.stop).not.toHaveBeenCalled();
  expect(rt.stream).toBe(second.stream);
  expect(first.options.onActive).not.toHaveBeenCalled();
  expect(second.options.onActive).toHaveBeenCalledOnce();
  expect(second.options.setLoading).toHaveBeenLastCalledWith(false);
  expect(DETECTOR.close).not.toHaveBeenCalled();
});

it("طلبان متتاليان والقديم يصل أولًا: بثه يُطفأ، والجديد يعمل", async () => {
  const first = fixture();
  const second = fixture();
  const { rt } = second;
  const firstGrant = deferred<MediaStream>();
  const secondGrant = deferred<MediaStream>();
  vi.mocked(openCameraStream)
    .mockReturnValueOnce(firstGrant.promise)
    .mockReturnValueOnce(secondGrant.promise);
  vi.mocked(createPoseDetector).mockResolvedValue(DETECTOR);
  const stale = connectCamera(rt, first.options, vi.fn());
  const live = connectCamera(rt, second.options, vi.fn());
  firstGrant.resolve(first.stream);
  expect(await stale).toBeNull();
  expect(first.stop).toHaveBeenCalledOnce();
  secondGrant.resolve(second.stream);
  expect(await live).toBe(DETECTOR);
  expect(second.stop).not.toHaveBeenCalled();
});

it("رفض الإذن للطلب الحالي يصل إلى الشاشة كما هو، ورفض طلب ملغى يُبتلع", async () => {
  const { rt, options } = fixture();
  const denied = Object.assign(new Error("denied"), { name: "NotAllowedError" });
  vi.mocked(openCameraStream).mockRejectedValueOnce(denied);
  await expect(connectCamera(rt, options, vi.fn())).rejects.toBe(denied);
  const grant = deferred<MediaStream>();
  vi.mocked(openCameraStream).mockReturnValueOnce(grant.promise);
  const cancelled = connectCamera(rt, options, vi.fn());
  stopCamera(rt);
  grant.reject(denied);
  expect(await cancelled).toBeNull();
});

it("انتظار إذن الكاميرا ليس تحميلًا: المؤشر لتحميل المحرك وحده وينطفئ بعده", async () => {
  const { rt, stream, options } = fixture();
  const grant = deferred<MediaStream>();
  const engine = deferred<typeof DETECTOR>();
  vi.mocked(openCameraStream).mockReturnValueOnce(grant.promise);
  vi.mocked(createPoseDetector).mockReturnValueOnce(engine.promise);
  const pending = connectCamera(rt, options, vi.fn());
  // المتصفح يسأل عن الإذن: لا «جارٍ التحميل» ولا زر معطَّل
  expect(options.setLoading).not.toHaveBeenCalledWith(true);
  grant.resolve(stream);
  await vi.waitFor(() => {
    expect(options.setLoading).toHaveBeenLastCalledWith(true);
  });
  expect(options.onActive).toHaveBeenCalledOnce();
  engine.resolve(DETECTOR);
  expect(await pending).toBe(DETECTOR);
  expect(options.setLoading).toHaveBeenLastCalledWith(false);
});

it("رفض الإذن بعد طلب أُلغي وهو يحمّل المحرك لا يترك «جارٍ التحميل» مضاءً", async () => {
  const { rt, stream, options } = fixture();
  vi.mocked(openCameraStream).mockResolvedValueOnce(stream);
  vi.mocked(createPoseDetector).mockReturnValueOnce(deferred<typeof DETECTOR>().promise);
  void connectCamera(rt, options, vi.fn());
  await vi.waitFor(() => {
    expect(options.setLoading).toHaveBeenLastCalledWith(true);
  });
  const denied = Object.assign(new Error("denied"), { name: "NotAllowedError" });
  vi.mocked(openCameraStream).mockRejectedValueOnce(denied);
  await expect(connectCamera(rt, options, vi.fn())).rejects.toBe(denied);
  expect(options.setLoading).toHaveBeenLastCalledWith(false);
});

it("فشل تحميل المحرك: البث يبقى والخطأ باسمه، والمؤشر ينطفئ", async () => {
  const { rt, stream, stop, options } = fixture();
  vi.mocked(openCameraStream).mockResolvedValueOnce(stream);
  vi.mocked(createPoseDetector).mockRejectedValueOnce(new Error("network"));
  await expect(connectCamera(rt, options, vi.fn())).rejects.toThrow("VISION_ENGINE_LOAD_FAILED");
  expect(stop).not.toHaveBeenCalled();
  expect(options.onActive).toHaveBeenCalledOnce();
  expect(options.setLoading).toHaveBeenLastCalledWith(false);
});

it("إيقاف أثناء تشغيل الفيديو: البث يُطفأ ولا تُعلَن الكاميرا نشطة", async () => {
  const { rt, stream, stop, play, options } = fixture();
  vi.mocked(openCameraStream).mockResolvedValueOnce(stream);
  const playing = deferred<undefined>();
  play.mockReturnValueOnce(playing.promise);
  const pending = connectCamera(rt, options, vi.fn());
  await vi.waitFor(() => {
    expect(play).toHaveBeenCalledOnce();
  });
  stopCamera(rt);
  playing.reject(Object.assign(new Error("abort"), { name: "AbortError" }));
  expect(await pending).toBeNull();
  expect(stop).toHaveBeenCalledOnce();
  expect(options.onActive).not.toHaveBeenCalled();
});
