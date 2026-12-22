import { copy } from "../../data/copy";
import { setPrefs } from "../../lib/prefs";
import { usePrefs } from "../../lib/usePrefs";

/** The site's sound switch, repeated inside the full-screen rooms where the corner one is hidden. */
export function SoundToggle() {
  const { sound } = usePrefs();
  return (
    <button type="button" className="gar-sound" aria-pressed={sound} data-fx-ignore="1" onClick={() => setPrefs({ sound: !sound })}>
      {sound ? copy.labs.garage.soundOn : copy.labs.garage.soundOff}
    </button>
  );
}
