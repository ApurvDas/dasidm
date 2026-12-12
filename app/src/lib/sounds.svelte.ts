const key = 'dasidm.clickSounds';
let audio: AudioContext | undefined;
let idleTimer: ReturnType<typeof setTimeout>;
const sounds = new Map<number, AudioBuffer>();

function preference() {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

export const feedback = $state({ enabled: preference() });

export function toggleSounds() {
  feedback.enabled = !feedback.enabled;
  try {
    localStorage.setItem(key, feedback.enabled ? 'on' : 'off');
  } catch {
    // The toggle still works for this session if storage is unavailable.
  }
  if (feedback.enabled) play(640);
}

// A short impact followed by two damped resonances, like a mechanical switch.
function impact(context: AudioContext, pitch: number) {
  const cached = sounds.get(pitch);
  if (cached) return cached;
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.057), rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate;
    const phase = 2 * Math.PI * pitch * time;
    const tap = (Math.random() - 0.5) * Math.exp(-time * 850);
    const body = Math.sin(phase) + 0.36 * Math.sin(phase * 2.67);
    samples[i] = 0.085 * (tap + body * Math.exp(-time * 128));
  }
  sounds.set(pitch, buffer);
  return buffer;
}

// A pair of struck notes a fifth apart. The low D under the second strike
// lands with the arrow. Render once per launch, at the output device's rate.
function chime(context: AudioContext) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.92), rate);
  const samples = buffer.getChannelData(0);
  function strike(start: number, pitch: number, gain: number, decay: number) {
    const offset = Math.round(start * rate);
    for (let i = offset; i < samples.length; i++) {
      const t = (i - offset) / rate;
      const phase = 2 * Math.PI * pitch * t;
      const body = Math.sin(phase) + 0.24 * Math.sin(2 * phase);
      const ring = 0.16 * Math.sin(3.01 * phase) * Math.exp(-26 * t);
      const envelope = (1 - Math.exp(-380 * t)) * Math.exp(-decay * t);
      samples[i] += gain * (body + ring) * envelope;
    }
  }
  strike(0.08, 293.66, 0.074, 8);
  strike(0.26, 440, 0.067, 9);
  strike(0.26, 146.83, 0.088, 15);
  const tap = impact(context, 340).getChannelData(0);
  const offset = Math.round(0.26 * rate);
  for (let i = 0; i < tap.length; i++) samples[offset + i] += 0.55 * tap[i];
  return buffer;
}

function playBuffer(makeBuffer: (context: AudioContext) => AudioBuffer) {
  try {
    audio ??= new AudioContext({ latencyHint: 'interactive' });
    const context = audio;
    if (context.state === 'suspended') void context.resume().catch(() => {});
    const source = context.createBufferSource();
    source.buffer = makeBuffer(context);
    source.connect(context.destination);
    source.start();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => void context.suspend().catch(() => {}), 3000);
    return source;
  } catch {
    // An unavailable output device must never block startup or input.
  }
}

function play(pitch: number) {
  playBuffer((context) => impact(context, pitch));
}

export function playStartup() {
  if (!feedback.enabled) return;
  const source = playBuffer(chime);
  // Never leave a suspended intro queued for the user's first click.
  return () => source?.stop();
}

function onClick(event: MouseEvent) {
  if (!feedback.enabled || !event.isTrusted || !(event.target instanceof Element)) return;
  const target = event.target;
  if (target.closest('[data-sound-toggle], :disabled')) return;
  // A label's default action sends a second click to its control.
  const control = target.closest('label')?.control;
  if (control && !control.contains(target) && !target.closest('button, a')) return;
  if (target.closest('.danger, .win .x')) play(194);
  else if (target.closest('.primary, .actions button, .partsbtn')) play(340);
  else if (target.closest('.chip, .tab, input, select')) play(840);
  else play(640);
}

export function listenForClicks() {
  // Capture also covers menus and controls that stop propagation.
  window.addEventListener('click', onClick, true);
  window.addEventListener('auxclick', onClick, true);
  return () => {
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('auxclick', onClick, true);
    clearTimeout(idleTimer);
    void audio?.close().catch(() => {});
    audio = undefined;
    sounds.clear();
  };
}
