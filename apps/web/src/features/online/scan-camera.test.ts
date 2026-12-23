import { expect, it, vi } from "vitest";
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
  const options = {
    video: { play: vi.fn() } as unknown as HTMLVideoElement,
    facingMode: "user" as const,
    onDevices: vi.fn(),
    onActive: vi.fn(),
    setLoading: vi.fn(),
  };
  return { rt, stream, stop, options };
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
