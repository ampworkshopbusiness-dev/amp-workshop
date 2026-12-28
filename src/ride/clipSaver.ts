/** Turns a playing replay into a video file, on the rider's own device. Nothing is uploaded. */
/** H.264 first, which every phone and app plays, at the level full HD at 60 pictures a second needs. */
const TYPES = ["video/mp4;codecs=avc1.64002A,mp4a.40.2", "video/mp4;codecs=avc1.42E02A,mp4a.40.2", "video/mp4;codecs=avc1.64002A,opus", "video/mp4;codecs=avc1.64002A", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
/** A video by the clock can be this long, seconds. */
export const TAKE_MAX = 60;
/** Pictures a second. A device that draws fewer than this records what it drew. */
export const TAKE_FPS = 60;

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

/** `title` null: a clean recording, with only a small name on it. */
export function startClip(source: HTMLCanvasElement, sound: MediaStream | null, title: string | null, brand: string): ClipSaver {
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
  /* Always full HD, the way the screen is held. What doesn't fit the shape is cut off evenly at the edges. */
  const upright = innerHeight > innerWidth;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = upright ? [1080, 1920] : [1920, 1080];
  const part = () => {
    const { width: W, height: H } = source;
    const shape = canvas.width / canvas.height;
    const [sw, sh] = [Math.min(W, H * shape), Math.min(H, W / shape)];
    return [(W - sw) / 2, (H - sh) / 2, sw, sh] as const;
  };
  const g = canvas.getContext("2d", { alpha: false })!;
  const [w, h] = [canvas.width, canvas.height];
  const unit = Math.min(w, h) / 100;
  const draw = () => {
    /* The garage picture is see-through where there is no wall. */
    g.fillStyle = "#070b13";
    g.fillRect(0, 0, w, h);
    g.drawImage(source, ...part(), 0, 0, w, h);
    if (title === null) {
      g.fillStyle = "rgba(255,255,255,.82)";
      g.font = `600 ${unit * 3.6}px Inter, system-ui, sans-serif`;
      g.textAlign = "center";
      g.fillText(brand, w / 2, unit * (upright ? 13 : 7));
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
  const stream = canvas.captureStream(TAKE_FPS);
  for (const track of sound?.getAudioTracks() ?? []) stream.addTrack(track);
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 12_000_000 });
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
