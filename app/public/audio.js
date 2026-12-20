import { t } from "./i18n.js";
/**
 * Browser-only sound. Jingle Bells chorus (James Lord Pierpont, 1857, public
 * domain), synthesized locally. No recordings, network requests or autoplay.
 */
const KEY = "elka:sound";
const BEAT = 60 / 150;
const MELODY = "E4 1,E4 1,E4 2,E4 1,E4 1,E4 2,E4 1,G4 1,C4 1.5,D4 .5,E4 4,F4 1,F4 1,F4 1.5,F4 .5,F4 1,E4 1,E4 1,E4 .5,E4 .5,E4 1,D4 1,D4 1,E4 1,D4 2,G4 2,E4 1,E4 1,E4 2,E4 1,E4 1,E4 2,E4 1,G4 1,C4 1.5,D4 .5,E4 4,F4 1,F4 1,F4 1.5,F4 .5,F4 1,E4 1,E4 1,E4 .5,E4 .5,G4 1,G4 1,F4 1,D4 1,C4 4".split(",").map(note => note.split(" "));
const HZ = { C4:261.63,D4:293.66,E4:329.63,F4:349.23,G4:392,C5:523.25,E5:659.25,G5:783.99,C3:130.81,G3:196 };
const FX = {
  bid: [[523,0,.09]], pass: [[196,0,.12]], tick: [[1200,0,.04]],
  vote: [[659,0,.08],[784,.06,.1]], win: [[523,0,.12],[659,.1,.12],[784,.2,.25]],
  bad: [[330,0,.18],[294,.16,.18],[262,.32,.28]],
  fanfare: [[262,0,.15],[330,.15,.15],[392,.3,.15],[523,.45,.5]],
  next: [[392,0,.1],[523,.07,.12]],
};

/** Pure transition detector. Initial snapshots and identical rebroadcasts are silent. */
export function cueFor(previous, current) {
  if (!previous || !current) return null;
  if (current.phase === "done" && previous.phase !== "done") return "fanfare";
  if (current.phase === "voting" && previous.phase !== "voting") return "next";
  if (current.phase === "voting" && current.votes?.count > previous.votes?.count) return "vote";
  if (current.phase !== "auction" || previous.phase !== "auction") return null;
  const a = previous.lot, b = current.lot;
  if (!a || !b) return null;
  if (a.index !== b.index) return "next";
  if (a.res === null && b.res !== null) {
    if (b.res < 0) return "pass";
    // Only the buyer's already-authorized view contains reveal text.
    if (b.reveal && /пустая|кот уронил|дырявый|гринч|прокисшие/i.test(b.reveal)) return "bad";
    return "win";
  }
  if (b.bid > a.bid) return "bid";
  if (b.out.length > a.out.length) return "pass";
  return null;
}

export function installAudio(button) {
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== "0"; } catch {}
  let context = null, master = null, interval = null, position = 0, next = 0;
  let unlocked = false, tickTurn = null, tickMask = 0;
  const updateButton = () => {
    button.textContent = enabled ? t("🔊 Звук","🔊 Sound") : t("🔇 Без звука","🔇 Muted");
    button.setAttribute("aria-pressed", String(enabled));
    button.setAttribute("aria-label",t("Музыка и звуки","Music and sounds"));
  };
  const stop = () => {
    clearInterval(interval);
    interval = null;
    if (master && context) master.gain.setValueAtTime(0, context.currentTime);
  };
  const tone = (frequency, time, duration, volume, kind = "triangle") => {
    if (!context || !master || !enabled || context.state !== "running") return;
    const oscillator = context.createOscillator(), envelope = context.createGain();
    oscillator.type = kind;
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.001,time);
    envelope.gain.linearRampToValueAtTime(volume,time + .01);
    envelope.gain.exponentialRampToValueAtTime(.001,time + duration);
    oscillator.connect(envelope); envelope.connect(master);
    oscillator.start(time); oscillator.stop(time + duration + .03);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  };
  const schedule = () => {
    if (!context || context.state !== "running" || !enabled || document.hidden) return;
    if (next < context.currentTime - .2) next = context.currentTime + .05;
    for (let n = 0; n < 16 && next < context.currentTime + .3; n++) {
      const [note, beats] = MELODY[position % MELODY.length];
      const length = Number(beats) * BEAT;
      tone(HZ[note], next, Math.max(.13,length*.85), .10);
      tone(HZ[note]*2, next, .18, .022, "sine");
      if (position % 2 === 0) tone(position % 8 < 4 ? HZ.C3 : HZ.G3, next, BEAT, .045, "sine");
      next += length; position++;
    }
  };
  async function start() {
    if (!enabled || !unlocked || document.hidden) return;
    try {
      if (!context) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
      }
      if (context.state === "suspended") await context.resume();
      if (!enabled || document.hidden || context.state !== "running") return;
      master.gain.setValueAtTime(.22, context.currentTime);
      if (interval === null) {
        next = context.currentTime + .05;
        schedule();
        interval = setInterval(schedule, 100);
      }
    } catch { /* Audio may be unavailable; the game still works. */ }
  }
  function gesture(event) {
    if (!event.isTrusted || event.target?.closest?.("#snd")) return;
    unlocked = true;
    void start();
  }
  button.addEventListener("click", event => {
    if (!event.isTrusted) return;
    unlocked = true;
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? "1" : "0"); } catch {}
    updateButton();
    if (enabled) void start(); else stop();
  });
  document.addEventListener("pointerdown", gesture);
  document.addEventListener("keydown", gesture);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop(); else if (unlocked) void start();
  });
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", () => { if (unlocked) void start(); });
  updateButton();

  function sound(cue) {
    if (!enabled || !context || context.state !== "running" || document.hidden || !FX[cue]) return;
    const now = context.currentTime + .02;
    for (const [f, offset, duration] of FX[cue]) tone(f, now + offset, duration, .2);
  }
  return {
    refresh: updateButton,
    transition(previous, current) { sound(cueFor(previous, current)); },
    tick(turnId, left) {
      const seconds = Math.ceil(left / 1000);
      if (!turnId || seconds < 1 || seconds > 5) return;
      if (turnId !== tickTurn) { tickTurn = turnId; tickMask = 0; }
      const bit = 1 << seconds;
      if (tickMask & bit) return;
      tickMask |= bit;
      sound("tick");
    },
  };
}
