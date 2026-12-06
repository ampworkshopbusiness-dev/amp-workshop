import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ACCENTS,
  DEFAULTS,
  LANGS,
  MOTIONS,
  THEMES,
  setPrefs,
  type AccentId,
  type MotionLevel,
  type ThemeMode,
} from "../../lib/prefs";
import { usePrefs } from "../../lib/usePrefs";
import { fx, unlock } from "../../lib/fx";

/**
 * The reader's own controls: theme, accent color, language.
 *
 * Bottom-left and always present because a setting you have to hunt for on a phone
 * is a setting nobody finds. It is deliberately not hover-reveal, and it clears the
 * iOS home-indicator area, since almost all traffic here is mobile.
 *
 * The panel is a disclosure, not a modal: nothing behind it stops working, and the
 * change lands the moment it is tapped so the preview *is* the confirmation.
 */
export function SettingsDock() {
  const prefs = usePrefs();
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
    <div
      ref={wrap}
      style={{
        position: "fixed",
        left: "max(12px, env(safe-area-inset-left))",
        bottom: "max(12px, env(safe-area-inset-bottom))",
        zIndex: 40,
        display: "grid",
        justifyItems: "start",
        gap: 8,
      }}
    >
      {open && (
        <section
          className="panel"
          aria-label="Theme and language settings"
          style={{
            width: "min(340px, calc(100vw - 28px))",
            maxHeight: "min(70vh, 520px)",
            overflowY: "auto",
            padding: 14,
            display: "grid",
            gap: 14,
            boxShadow: "0 18px 44px var(--scrim)",
          }}
        >
          <Group title="Theme" note="Applies to this browser only - nothing about your visit is stored on a server here.">
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {THEMES.map((t) => (
                <Pick
                  key={t.id}
                  on={prefs.theme === t.id}
                  label={t.label}
                  title={t.note}
                  onClick={() => setPrefs({ theme: t.id as ThemeMode })}
                />
              ))}
            </div>
          </Group>

          <Group title="Colour" note="Changes the accent: buttons, links, the highlight in the animations. Amber and rose keep their meaning so a warning still looks like a warning.">
            <div style={{ display: "flex", gap: 9, flexWrap: "wrap", alignItems: "center" }}>
              {ACCENTS.map((a) => (
                <Swatch
                  key={a.id}
                  swatch={a.swatch}
                  label={a.label}
                  on={prefs.accent === a.id}
                  onClick={() => setPrefs({ accent: a.id as AccentId })}
                />
              ))}
            </div>
          </Group>

          <Group
            title="Sound & feel"
            note="Nothing plays before you touch the page - the browser would refuse it anyway. Muting from the speaker button works from anywhere on the site."
          >
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              <Pick on={prefs.sound} label="Sound on" onClick={() => setPrefs({ sound: true })} />
              <Pick on={!prefs.sound} label="Sound off" onClick={() => setPrefs({ sound: false })} />
              <Pick
                on={prefs.haptics}
                label="Vibrate on tap"
                title="Phones with a motor buzz once on a press. Nothing on a laptop."
                onClick={() => setPrefs({ haptics: !prefs.haptics })}
              />
            </div>
            <label style={{ display: "grid", gap: 4 }}>
              <span className="muted" style={{ fontSize: 12.6 }}>
                Volume - drag it and you hear each step
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.volume * 100)}
                disabled={!prefs.sound}
                aria-label={`Sound volume, ${Math.round(prefs.volume * 100)} percent`}
                onChange={(e) => setPrefs({ volume: Number(e.target.value) / 100 })}
                style={{ width: "100%", accentColor: "var(--volt)", cursor: "pointer" }}
              />
            </label>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {MOTIONS.map((m) => (
                <Pick
                  key={m.id}
                  on={prefs.motion === m.id}
                  label={m.label}
                  title={m.note}
                  onClick={() => setPrefs({ motion: m.id as MotionLevel })}
                />
              ))}
            </div>
            <button
              type="button"
              data-fx-ignore="1"
              className="btn btn-ghost"
              style={{ padding: "8px 12px", fontSize: 13, alignSelf: "start" }}
              onClick={() => {
                unlock();
                setPrefs({ sound: true });
                fx("good");
              }}
            >
              Play a sample
            </button>
          </Group>

          <Group title="Language" note="Nothing here is translated by a person yet. Pick one, and the note below tells you how to get your browser to translate the page.">
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {LANGS.map((l) => (
                <Pick
                  key={l.id}
                  on={prefs.lang === l.id}
                  label={l.label}
                  onClick={() => setPrefs({ lang: l.id })}
                />
              ))}
            </div>
            {prefs.lang !== "en" && <TranslateHow lang={prefs.lang} />}
          </Group>

          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "9px 13px", fontSize: 13.2, alignSelf: "start" }}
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
      <div style={{ display: "grid", gap: 8 }}>
        {/*
          Outside the panel on purpose. A sound you cannot silence without opening a menu
          is a sound people resent, so the mute is one tap from any page and never hidden.
          On top because it is the one a thumb goes for first.
        */}
        <button
          type="button"
          className={`btn fx-mute${hint ? " fx-mute-hint" : ""}`}
          aria-pressed={prefs.sound}
          aria-label={prefs.sound ? "Sound is on - tap to mute" : "Sound is off - tap to unmute"}
          title={prefs.sound ? "Sound on - tap to mute" : "Sound off - tap to unmute"}
          onClick={toggleSound}
          style={{
            gap: 7,
            padding: "11px 14px",
            fontSize: 13.5,
            background: "var(--panel)",
            borderColor: prefs.sound
              ? "color-mix(in oklab, var(--volt) 45%, transparent)"
              : "var(--line)",
            color: prefs.sound ? "var(--text)" : "var(--muted)",
            boxShadow: "0 10px 26px var(--scrim)",
          }}
        >
          <Speaker on={prefs.sound} />
          {prefs.sound ? "Sound" : "Muted"}
        </button>

        <button
          ref={btn}
          type="button"
          className="btn"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          style={{
            gap: 8,
            padding: "11px 15px",
            fontSize: 13.5,
            background: "var(--panel)",
            borderColor: open ? "color-mix(in oklab, var(--volt) 55%, transparent)" : "var(--line)",
            color: "var(--text)",
            boxShadow: "0 10px 26px var(--scrim)",
          }}
        >
          <Gear />
          Settings
        </button>
      </div>
    </div>
  );
}

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div>
        <b style={{ fontSize: 13.6 }}>{title}</b>
        <p className="muted" style={{ margin: "3px 0 0", fontSize: 12.6, lineHeight: 1.55 }}>
          {note}
        </p>
      </div>
      {children}
    </div>
  );
}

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
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className="chip"
      style={{
        padding: "7px 11px",
        fontSize: 12.4,
        cursor: "pointer",
        background: on ? "var(--raise)" : "var(--well)",
        borderColor: on ? "color-mix(in oklab, var(--volt) 55%, transparent)" : "var(--line)",
        color: on ? "var(--text)" : "var(--muted)",
        textTransform: "none",
        letterSpacing: 0,
      }}
    >
      {label}
    </button>
  );
}

/**
 * The swatch is the one place a literal color belongs: it has to show the hue being
 * offered, not the hue currently applied.
 */
function Swatch({
  swatch,
  label,
  on,
  onClick,
}: {
  swatch: string;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      title={label}
      style={{
        width: 30,
        height: 30,
        borderRadius: 999,
        cursor: "pointer",
        background: swatch,
        border: on ? "2px solid var(--text)" : "2px solid var(--line)",
        outline: on ? `2px solid color-mix(in oklab, ${swatch} 40%, transparent)` : "none",
        outlineOffset: 2,
        padding: 0,
      }}
    />
  );
}

const LABELS: Record<string, string> = Object.fromEntries(LANGS.map((l) => [l.id, l.label]));

/** The language name as it should read inside a sentence. */
const shortName = (id: string) => (LABELS[id] ?? id).split(" -")[0].replace(/\s*\(.*\)/, "");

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
    <div
      style={{
        border: "1px solid color-mix(in oklab, var(--warn) 38%, transparent)",
        background: "color-mix(in oklab, var(--warn) 9%, var(--well))",
        borderRadius: 12,
        padding: "11px 13px",
        fontSize: 13,
        lineHeight: 1.6,
        color: "var(--warn-soft)",
      }}
    >
      <b>Machine translation, not mine. </b>
      The numbers stay English whatever you pick. To read it in {name}: {steps}.
      <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.4, lineHeight: 1.55 }}>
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
