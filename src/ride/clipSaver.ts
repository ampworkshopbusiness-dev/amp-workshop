/** Turns a playing replay into a video file, on the rider's own device. Nothing is uploaded. */
const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
/** Longest side of the video. */
const SIDE = 1280;

export const canSaveClips = (): boolean =>
  typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && TYPES.some((t) => MediaRecorder.isTypeSupported(t));

export interface ClipSaver {
  /** Copies the picture just drawn into the video. */
  draw(): void;
  /** Ends the video and gives back the file. */
  finish(): Promise<Blob>;
  cancel(): void;
}

export function startClip(source: HTMLCanvasElement, sound: MediaStream | null, title: string, brand: string): ClipSaver {
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
  /* Never bigger than SIDE, and never so small that the words turn to mush. */
  const long = Math.max(source.width, source.height);
  const k = Math.min(SIDE, Math.max(960, long)) / long;
  const canvas = document.createElement("canvas");
  /* Video needs even sizes. */
  canvas.width = Math.round((source.width * k) / 2) * 2;
  canvas.height = Math.round((source.height * k) / 2) * 2;
  const g = canvas.getContext("2d", { alpha: false })!;
  const [w, h] = [canvas.width, canvas.height];
  const unit = Math.min(w, h) / 100;
  const draw = () => {
    g.drawImage(source, 0, 0, w, h);
    const fade = g.createLinearGradient(0, h - unit * 26, 0, h);
    fade.addColorStop(0, "rgba(4,6,10,0)");
    fade.addColorStop(1, "rgba(4,6,10,.78)");
    g.fillStyle = fade;
    g.fillRect(0, h - unit * 26, w, unit * 26);
    g.fillStyle = "#fff";
    g.font = `700 ${unit * 7}px Inter, system-ui, sans-serif`;
    g.fillText(title, unit * 5, h - unit * 10.5);
    g.fillStyle = "#59d8ff";
    g.font = `600 ${unit * 4}px Inter, system-ui, sans-serif`;
    g.fillText(brand, unit * 5, h - unit * 4.5);
  };
  draw();
  const stream = canvas.captureStream(30);
  for (const track of sound?.getAudioTracks() ?? []) stream.addTrack(track);
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 7_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  /* Another tab on top stops the picture, so the video waits too. */
  const onHide = () => {
    if (document.hidden && rec.state === "recording") rec.pause();
    else if (!document.hidden && rec.state === "paused") rec.resume();
  };
  document.addEventListener("visibilitychange", onHide);
  const close = () => {
    document.removeEventListener("visibilitychange", onHide);
    for (const t of stream.getTracks()) t.stop();
  };
  rec.start(500);
  return {
    draw,
    finish: () =>
      new Promise((done, fail) => {
        rec.onstop = () => {
          close();
          const blob = new Blob(parts, { type: (rec.mimeType || type || "video/webm").split(";")[0] });
          if (blob.size) done(blob);
          else fail(new Error("empty"));
        };
        if (rec.state === "inactive") rec.onstop(new Event("stop"));
        else rec.stop();
      }),
    cancel() {
      if (rec.state !== "inactive") rec.stop();
      close();
    },
  };
}
