/** Turns a playing replay into a video file, on the rider's own device. Nothing is uploaded. */
const TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
/** A video by the clock can be this long, seconds. */
export const TAKE_MAX = 60;
/** Longest side of the video. */
const SIDE = 1280;

export const canSaveClips = (): boolean =>
  typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && TYPES.some((t) => MediaRecorder.isTypeSupported(t));

export interface ClipSaver {
  /** Copies the picture just drawn into the video. */
  draw(): void;
  /** Stops the clock while the ride is paused. */
  hold(on: boolean): void;
  /** Ends the video and gives back the file. */
  finish(): Promise<Blob>;
  cancel(): void;
}

/** Hands a finished video to the browser as a download. */
export function download(blob: Blob, kind: string): { url: string; name: string } {
  const file = { url: URL.createObjectURL(blob), name: `amp-workshop-${kind}.${blob.type.includes("mp4") ? "mp4" : "webm"}` };
  const a = document.createElement("a");
  a.href = file.url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  return file;
}

/** `title` null: a reel. Upright, 9 by 16, cut from the middle of the picture, with only a small name on it. */
export function startClip(source: HTMLCanvasElement, sound: MediaStream | null, title: string | null, brand: string): ClipSaver {
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
  /* Never bigger than SIDE, and never so small that the words turn to mush. */
  const part = () => {
    const { width: W, height: H } = source;
    const [sw, sh] = title === null ? [Math.min(W, (H * 9) / 16), Math.min(H, (W * 16) / 9)] : [W, H];
    return [(W - sw) / 2, (H - sh) / 2, sw, sh] as const;
  };
  const [, , wide, tall] = part();
  const long = Math.max(wide, tall);
  const k = Math.min(SIDE, Math.max(960, long)) / long;
  const canvas = document.createElement("canvas");
  /* Video needs even sizes. */
  canvas.width = Math.round((wide * k) / 2) * 2;
  canvas.height = Math.round((tall * k) / 2) * 2;
  const g = canvas.getContext("2d", { alpha: false })!;
  const [w, h] = [canvas.width, canvas.height];
  const unit = Math.min(w, h) / 100;
  const draw = () => {
    g.drawImage(source, ...part(), 0, 0, w, h);
    if (title === null) {
      g.fillStyle = "rgba(255,255,255,.82)";
      g.font = `600 ${unit * 3.6}px Inter, system-ui, sans-serif`;
      g.textAlign = "center";
      g.fillText(brand, w / 2, unit * 13);
      return;
    }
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
  const stream = canvas.captureStream(30);
  for (const track of sound?.getAudioTracks() ?? []) stream.addTrack(track);
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 7_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  /* Another tab on top stops the picture, so the video waits too. */
  let held = false;
  const onHide = () => {
    const wait = held || document.hidden;
    if (wait && rec.state === "recording") rec.pause();
    else if (!wait && rec.state === "paused") rec.resume();
  };
  document.addEventListener("visibilitychange", onHide);
  const close = () => {
    document.removeEventListener("visibilitychange", onHide);
    for (const t of stream.getTracks()) t.stop();
  };
  let going = false;
  return {
    /* Starts with the first real picture, so the video never opens on black. */
    draw() {
      draw();
      if (!going) (going = true), rec.start(500);
    },
    hold(on) {
      held = on;
      onHide();
    },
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
