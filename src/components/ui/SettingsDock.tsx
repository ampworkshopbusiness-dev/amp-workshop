import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ACCENTS,
  DEFAULTS,
  LANGS,
  MOTIONS,
  QUALITIES,
  TEXTS,
  setPrefs,
  type MotionLevel,
  type QualityLevel,
  type TextSize,
} from "../../lib/prefs";
import { usePrefs } from "../../lib/usePrefs";
import { fx, unlock } from "../../lib/fx";
import { useSyncExternalStore } from "react";
import { getTranslationState, subscribeTranslation, type TranslationState } from "../../lib/translate";

/**
 * The reader's own controls: theme, accent color, language.
 *
 * Bottom-left and always present because a setting you have to hunt for on a phone
 * is a setting nobody finds. It is deliberately not hover-reveal, and it clears the
 * iOS home-indicator area, since almost all traffic here is mobile.
 *
 * The panel is a disclosure, not a modal: nothing behind it stops working, and the
 * change lands the moment it is tapped so the preview *is* the confirmation.
 *
 * Every measurement used to be an inline style, which is why the picks were 12.4px and
 * the colour swatches were a 30px circle nobody could hit with a thumb. They are classes
 * in `src/styles/shell.css` now, off the `--fs-*` / `--sp-*` ramp, with 44px targets on
 * every control a reader acts on. The one inline style left is `--sw`, the literal hue a
 * swatch is showing.
 */
export function SettingsDock() {
  const prefs = usePrefs();
  const translateState = useSyncExternalStore(subscribeTranslation, getTranslationState, () => IDLE_STATE);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const dirty = JSON.stringify(prefs) !== JSON.stringify(DEFAULTS);

  /**
   * The pulse on the mute button is shown once per visit, not forever: a control that
   * always wiggles trains people to ignore it, and the point is only to say "this exists,
   * here is where you stop the noise" the first time a sound surprises someone.
   */
  const [hint, setHint] = useState(() => {
    try {
      return prefs.sound && sessionStorage.getItem("amp.soundHint") !== "1";
    } catch {
      return prefs.sound;
    }
  });
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => {
      setHint(false);
      try {
        sessionStorage.setItem("amp.soundHint", "1");
      } catch {
        /* Private mode: the pulse just comes back next visit. */
      }
    }, 9000);
    return () => window.clearTimeout(t);
  }, [hint]);

  const toggleSound = () => {
    unlock();
    const next = !prefs.sound;
    setPrefs({ sound: next });
    setHint(false);
    if (next) fx("good");
  };

  return (
    <div className="awsh-dock" ref={wrap} data-no-translate="1">
      {open && (
        <section
          className="panel awsh-dock-panel"
          id="awsh-dock-panel"
          /* A scrollable region has to be reachable by keyboard to be scrollable by
             keyboard; the panel's own label is what gets announced on entry. */
          tabIndex={0}
          aria-label="Display and language settings"
        >
          <Group
            title="Accent"
            note="Pick the highlight colour for buttons, links, focus rings and borders. Backgrounds and panels stay neutral so it stands out. High contrast also makes text, borders and panels stronger."
          >
            <div className="awsh-choices awsh-accents" role="group" aria-label="Accent colour">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="awsh-pick awsh-accent"
                  aria-pressed={prefs.accent === a.id}
                  title={a.note}
                  onClick={() => setPrefs({ accent: a.id })}
                  style={{ "--sw": a.swatch } as CSSProperties}
                >
                  <span className="awsh-accent-dot" aria-hidden="true" />
                  {a.label}
                </button>
              ))}
            </div>
          </Group>

          <Group
            title="Quality"
            note="Low quality uses lighter 3D and fewer effects. High quality keeps the full 3D city, bike and battery detail."
          >
            <Choices label="Quality">
              {QUALITIES.map((q) => (
                <Pick
                  key={q.id}
                  on={prefs.quality === q.id}
                  label={q.label}
                  title={q.note}
                  onClick={() => setPrefs({ quality: q.id as QualityLevel })}
                />
              ))}
            </Choices>
          </Group>

          <Group
            title="Text size"
            note="Makes the words on every page larger. S is the standard size, M is ten percent larger and L is a quarter larger. Pick the one that reads comfortably; it is remembered on this device."
          >
            <Choices label="Text size">
              {TEXTS.map((t) => (
                <Pick
                  key={t.id}
                  on={prefs.textSize === t.id}
                  label={t.label}
                  title={t.note}
                  onClick={() => setPrefs({ textSize: t.id as TextSize })}
                />
              ))}
            </Choices>
          </Group>

          <Group
            title="Sound & feel"
            note="Sound starts off. Turn it on here or with the speaker button; nothing plays until you do, and the speaker button mutes it from anywhere on the site."
          >
            <Choices label="Sound">
              <Pick on={prefs.sound} label="Sound on" onClick={() => setPrefs({ sound: true })} />
              <Pick on={!prefs.sound} label="Sound off" onClick={() => setPrefs({ sound: false })} />
            </Choices>
            <Pick
              on={prefs.haptics}
              label="Vibrate on tap"
              title="Phones with a motor buzz once on a press. Nothing on a laptop."
              onClick={() => setPrefs({ haptics: !prefs.haptics })}
            />
            <label className="awsh-range-row">
              <span className="awsh-range-label">Volume - drag it and you hear each step</span>
              <input
                type="range"
                className="awsh-range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.volume * 100)}
                disabled={!prefs.sound}
                aria-label={`Sound volume, ${Math.round(prefs.volume * 100)} percent`}
                onChange={(e) => setPrefs({ volume: Number(e.target.value) / 100 })}
              />
            </label>
            <Choices label="Motion">
              {MOTIONS.map((m) => (
                <Pick
                  key={m.id}
                  on={prefs.motion === m.id}
                  label={m.label}
                  title={m.note}
                  onClick={() => setPrefs({ motion: m.id as MotionLevel })}
                />
              ))}
            </Choices>
            <button
              type="button"
              data-fx-ignore="1"
              className="btn btn-ghost awsh-sample"
              onClick={() => {
                unlock();
                setPrefs({ sound: true });
                fx("good");
              }}
            >
              Play a sample
            </button>
          </Group>

          <Group
            title="Language"
            note="Pick one and this browser translates the page for you. Machine translation, not a person; nothing is sent to me. The settings panel stays in English so you can always switch back."
          >
            <Choices label="Language">
              {LANGS.map((l) => (
                <Pick key={l.id} on={prefs.lang === l.id} label={l.label} onClick={() => setPrefs({ lang: l.id })} />
              ))}
            </Choices>
            {prefs.lang !== "en" && <TranslateNote lang={prefs.lang} state={translateState} />}
          </Group>

          <button
            type="button"
            className="btn btn-ghost awsh-reset"
            onClick={() => setPrefs({ ...DEFAULTS })}
            disabled={!dirty}
            aria-disabled={!dirty}
          >
            Reset to defaults
          </button>
        </section>
      )}

      {/*
        A single column, so the two read as one dock instead of two controls that
        happen to share a corner. Stretched to the same width by the grid - ragged
        right edges would look like a mistake at this size.
      */}
      <div className="awsh-dock-stack">
        {/*
          Outside the panel on purpose. A sound you cannot silence without opening a menu
          is a sound people resent, so the mute is one tap from any page on a wide screen.
          A phone hides this button and keeps the single Settings button; the same mute is
          then one group inside the panel. On top because it is the one a thumb goes for first.
        */}
        <button
          type="button"
          className={`btn awsh-dock-btn${hint ? " fx-mute-hint" : ""}`}
          data-hint={hint ? "1" : undefined}
          aria-pressed={prefs.sound}
          aria-label={prefs.sound ? "Sound is on - tap to mute" : "Sound is off - tap to unmute"}
          title={prefs.sound ? "Sound on - tap to mute" : "Sound off - tap to unmute"}
          onClick={toggleSound}
        >
          <Speaker on={prefs.sound} />
          <span className="awsh-dock-text">{prefs.sound ? "Sound" : "Muted"}</span>
        </button>

        <button
          ref={btn}
          type="button"
          className="btn awsh-dock-btn"
          aria-expanded={open}
          aria-controls={open ? "awsh-dock-panel" : undefined}
          aria-label="Settings"
          title="Settings"
          onClick={() => setOpen((v) => !v)}
        >
          <Gear />
          <span className="awsh-dock-text">Settings</span>
        </button>
      </div>
    </div>
  );
}

/**
 * A labelled block of choices. Group heading is the visible title; each row inside it is a
 * `role="group"` carrying that name, which is what makes "Dark, selected" an understandable
 * announcement rather than one of four anonymous buttons in a row.
 */
function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="awsh-group">
      <div>
        <b className="awsh-group-title">{title}</b>
        <p className="awsh-group-note">{note}</p>
      </div>
      {children}
    </div>
  );
}

/** One row of mutually exclusive choices, wrapping rather than scrolling on a phone. */
function Choices({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="awsh-choices" role="group" aria-label={label}>
      {children}
    </div>
  );
}

/**
 * One choice out of a named set. `aria-pressed` carries the state so it is announced with
 * the label, and the tick in the stylesheet carries it visually for anyone who cannot rely
 * on the accent edge.
 */
function Pick({
  on,
  label,
  title,
  onClick,
}: {
  on: boolean;
  label: string;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title} className="awsh-pick">
      {label}
    </button>
  );
}

const LABELS: Record<string, string> = Object.fromEntries(LANGS.map((l) => [l.id, l.label]));

/** The language name as it should read inside a sentence. */
const shortName = (id: string) => (LABELS[id] ?? id).split(" -")[0].replace(/\s*\(.*\)/, "");

const IDLE_STATE: TranslationState = { state: "idle" };

/**
 * What the language picker reports while the browser's translator works. When the
 * browser cannot translate (no built-in translator, or no model for the language) it
 * falls back to the manual browser-menu steps.
 */
function TranslateNote({ lang, state }: { lang: string; state: TranslationState }) {
  const name = shortName(lang);
  if (state.state === "preparing") {
    return (
      <div className="awsh-translate" role="status">
        <b>Preparing {name}… </b>
        {state.progress != null
          ? `Downloading this browser's translation model (${state.progress}%).`
          : "Starting this browser's translator."}
        <p className="awsh-translate-note">
          This can take a moment the first time. The page stays usable while it loads.
        </p>
      </div>
    );
  }
  if (state.state === "translating") {
    return (
      <div className="awsh-translate" role="status">
        <b>Translating into {name}… </b>
        {state.total > 0
          ? `${Math.min(state.done, state.total)} of ${state.total} lines done.`
          : "Reading the page."}
      </div>
    );
  }
  if (state.state === "active") {
    return (
      <div className="awsh-translate awsh-translate--live" role="status">
        <b>Machine translation is on. </b>
        This browser translated the page into {name}. Numbers, prices and the ride game stay as written.
        <p className="awsh-translate-note">
          Machine translation mishandles technical words - it has turned a torque figure into a fabric
          measurement before. Trust the English wording for anything you are about to tighten.
        </p>
      </div>
    );
  }
  if (state.state === "unsupported") {
    return (
      <>
        <div className="awsh-translate" role="status">
          <b>This browser could not translate the page by itself. </b>
          {state.reason} You can still use your browser&apos;s own translate menu.
        </div>
        <TranslateHow lang={lang} />
      </>
    );
  }
  return null;
}

/**
 * Says which menu to use, because "your browser can translate this" is not an
 * instruction. The detection is coarse on purpose - the browser build does not
 * matter, only which menu label to name.
 */
function TranslateHow({ lang }: { lang: string }) {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua);
  const android = /Android/.test(ua);
  const firefox = /Firefox/.test(ua);
  const chrome = /Chrome|CriOS/.test(ua) && !firefox;
  const name = shortName(lang);

  const steps = ios ? (
    <>
      tap <b>aA</b> in the Safari address bar, then <b>Translate to {name}</b>
    </>
  ) : android && chrome ? (
    <>
      tap the <b>⋮</b> menu in Chrome, then <b>Translate…</b> and pick {name}
    </>
  ) : firefox ? (
    <>
      right-click the page and choose <b>Translate Language…</b>
    </>
  ) : chrome ? (
    <>
      right-click the page and choose <b>Translate to {name}</b>
    </>
  ) : (
    <>use the translate option in your browser&apos;s menu</>
  );

  return (
    <div className="awsh-translate">
      <b>Machine translation, not mine. </b>
      The numbers stay English whatever you pick. To read it in {name}: {steps}.
      <p className="awsh-translate-note">
        Machine translation mishandles technical words - it has turned a torque figure into a
        fabric measurement before. Trust the English wording for anything you are about to tighten.
      </p>
    </div>
  );
}

function Gear() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M12 15.4A3.4 3.4 0 1 0 12 8.6a3.4 3.4 0 0 0 0 6.8Z"
        fill="none"
        stroke="var(--volt)"
        strokeWidth="1.7"
      />
      <path
        d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1"
        stroke="var(--volt)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Muted is a speaker with a cross rather than a speaker with nothing, because "no waves
 * drawn" reads as a loading state at 15px.
 */
function Speaker({ on }: { on: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 9.5h3L11 6v12L7 14.5H4z" fill={on ? "var(--volt)" : "none"} stroke="var(--volt)" strokeWidth="1.6" strokeLinejoin="round" />
      {on ? (
        <path
          d="M14.6 8.6a4.6 4.6 0 0 1 0 6.8M17.4 5.8a8.4 8.4 0 0 1 0 12.4"
          fill="none"
          stroke="var(--volt)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M15 9.5l5 5M20 9.5l-5 5"
          fill="none"
          stroke="var(--muted)"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
