import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

type Sfx = 'tick' | 'snap' | 'win' | 'bad' | 'n0' | 'n1' | 'n2' | 'n3' | 'n4' | 'n5';

const SOURCES: Record<Sfx, number> = {
  tick: require('../assets/sfx/tick.wav'),
  snap: require('../assets/sfx/snap.wav'),
  win: require('../assets/sfx/win.wav'),
  bad: require('../assets/sfx/bad.wav'),
  n0: require('../assets/sfx/note0.wav'),
  n1: require('../assets/sfx/note1.wav'),
  n2: require('../assets/sfx/note2.wav'),
  n3: require('../assets/sfx/note3.wav'),
  n4: require('../assets/sfx/note4.wav'),
  n5: require('../assets/sfx/note5.wav'),
};

const players: Partial<Record<Sfx, AudioPlayer>> = {};
let ready = false;

function init() {
  if (ready) return;
  ready = true;
  // respect the iPhone silent switch and never stop the user's music
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
}

export function playSfx(name: Sfx, enabled: boolean) {
  if (!enabled) return;
  try {
    init();
    let p = players[name];
    if (!p) {
      p = createAudioPlayer(SOURCES[name]);
      players[name] = p;
    }
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    /* sound is optional */
  }
}

/** Sound mode: colour index -> pentatonic note. */
export function playNote(colorIdx: number, enabled: boolean) {
  playSfx(`n${((colorIdx % 6) + 6) % 6}` as Sfx, enabled);
}

/** Plays a melody (colour indices) note by note. Returns a cancel function. */
export function playMelody(colors: number[], enabled: boolean, gap = 420): () => void {
  const timers = colors.map((c, i) => setTimeout(() => playNote(c, enabled), i * gap));
  return () => timers.forEach(clearTimeout);
}

export const haptic = {
  tick: (on: boolean) => on && Haptics.selectionAsync().catch(() => {}),
  snap: (on: boolean) => on && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  win: (on: boolean) => on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  warn: (on: boolean) => on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}),
};
