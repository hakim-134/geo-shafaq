// Small sounds, made on the spot (no files): tension near the end of a round, and the little
// rewards of a guess (the pin, the score counting up, the stars). Browsers keep audio muted
// until the player touches the page; the first tap or key unlocks it. The player can mute
// them all in the round's menu; it is remembered on this device.
import { load, save } from '#lib/storage.js';

let ctx: AudioContext | null = null;

export const sound = $state({ on: load('sound', '1') !== '0' });

export function setSound(on: boolean) {
	sound.on = on;
	save('sound', on ? '1' : '0');
	if (on) unlockAudio();
}

export function unlockAudio() {
	const AC =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!AC) return;
	ctx ??= new AC();
	if (ctx.state === 'suspended') return ctx.resume().catch(() => {});
}

function ready(): AudioContext | null {
	return sound.on && ctx && ctx.state === 'running' ? ctx : null;
}

/** One tone: a frequency (glides to `to` if given), how long, how loud, and its shape. */
function tone(
	freq: number,
	seconds: number,
	{
		to,
		gain = 0.12,
		type = 'sine',
		delay = 0,
		attack = 0.012
	}: { to?: number; gain?: number; type?: OscillatorType; delay?: number; attack?: number } = {},
	output?: AudioNode
) {
	const c = ready();
	if (!c) return;
	const at = c.currentTime + delay;
	const osc = c.createOscillator();
	const g = c.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, at);
	if (to) osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
	g.gain.setValueAtTime(0.0001, at);
	g.gain.exponentialRampToValueAtTime(gain, at + attack);
	g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
	osc.connect(g).connect(output ?? c.destination);
	osc.start(at);
	osc.stop(at + seconds + 0.02);
}

/** A breath of noise through a filter (a whoosh, a hit's crack): never a bare hiss. */
function noise(
	seconds: number,
	{
		freq = 1200,
		to,
		gain = 0.1,
		delay = 0,
		attack = 0.01
	}: { freq?: number; to?: number; gain?: number; delay?: number; attack?: number } = {},
	output?: AudioNode
) {
	const c = ready();
	if (!c) return;
	const at = c.currentTime + delay;
	const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	const src = c.createBufferSource();
	src.buffer = buffer;
	const filter = c.createBiquadFilter();
	filter.type = 'bandpass';
	filter.Q.value = 0.7;
	filter.frequency.setValueAtTime(freq, at);
	if (to) filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
	const g = c.createGain();
	g.gain.setValueAtTime(0.0001, at);
	g.gain.exponentialRampToValueAtTime(gain, at + attack);
	g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
	src
		.connect(filter)
		.connect(g)
		.connect(output ?? c.destination);
	src.start(at);
	src.stop(at + seconds + 0.02);
}

/** A struck bell: the note, and its overtones dying away sooner. */
function bell(freq: number, delay: number, gain: number, output: AudioNode) {
	tone(freq, 1.3, { gain, delay }, output);
	tone(freq * 2, 0.7, { gain: gain * 0.35, type: 'triangle', delay }, output);
	tone(freq * 3, 0.35, { gain: gain * 0.12, delay }, output);
}

export function beep(freq: number, seconds: number) {
	tone(freq, seconds, { gain: 0.12 });
}

/** The pin lands on the map. */
export const sfxPin = () => tone(520, 0.12, { to: 880, gain: 0.1, type: 'triangle' });

/** The guess flies off. */
export const sfxGuess = () => tone(300, 0.25, { to: 900, gain: 0.07, type: 'triangle' });

/** The score counting up: one soft tick, a little higher as it climbs (k from 0 to 1). */
export const sfxTick = (k: number) => tone(600 + 700 * k, 0.04, { gain: 0.04, type: 'square' });

/** A star pops in: the first, second and third climb a step each. */
export const sfxStar = (i: number) => {
	const f = [660, 880, 1175][i] ?? 1175;
	tone(f, 0.22, { gain: 0.1, type: 'triangle' });
	tone(f * 2, 0.16, { gain: 0.03, delay: 0.02 });
};

/** A perfect round, or a new best: a short rising fanfare. */
export const sfxFanfare = () =>
	[523, 659, 784, 1047].forEach((f, i) =>
		tone(f, i === 3 ? 0.5 : 0.16, { gain: 0.09, type: 'triangle', delay: i * 0.09 })
	);

/** Four bright notes resolve into a high bell: a whole quiz set known. */
export function sfx5k() {
	[1047, 1319, 1568, 2093].forEach((f, i) =>
		tone(f, 0.22, { type: 'triangle', gain: 0.09, delay: i * 0.07 })
	);
	tone(3136, 0.8, { gain: 0.045, delay: 0.21 });
}

// The 5 000 moment's three sounds, one for each way of playing it (FiveK.svelte), each in time
// with its picture. soft: someone else's 5 000 in a room, quieter and without the hits.

// Each take routes its notes through its own gain so unmounting silences even delayed notes.
function momentSound(schedule: (output: GainNode, soft: boolean) => void) {
	return (soft = false) => {
		const c = ready();
		if (!c) return;
		const output = c.createGain();
		output.connect(c.destination);
		schedule(output, soft);
		return () => output.disconnect();
	};
}

/** Shafaq: the dawn swells as a warm chord, and a bell blooms over it as the 5 000 settles. */
export const sfx5kDawn = momentSound((output, soft) => {
	const k = soft ? 0.5 : 1;
	noise(0.75, { freq: 400, to: 2400, gain: 0.035 * k, attack: 0.5 }, output);
	[523, 659, 784].forEach((f, i) =>
		tone(f, 1.2, { gain: 0.045 * k, type: 'triangle', attack: 0.55, delay: i * 0.04 }, output)
	);
	[1047, 1319, 1568].forEach((f, i) =>
		tone(f, 1, { gain: 0.05 * k, type: 'triangle', delay: 0.72 + i * 0.05 }, output)
	);
	tone(2093, 1.5, { gain: 0.03 * k, delay: 0.86 }, output);
});

/** Zarba: one hit (a deep thump and a crack), a bright stab, the stars flying up in notes. */
export const sfx5kHit = momentSound((output, soft) => {
	const k = soft ? 0.5 : 1;
	if (!soft) {
		tone(170, 0.34, { to: 45, gain: 0.4, delay: 0.09 }, output);
		noise(0.2, { freq: 1600, gain: 0.16, delay: 0.09 }, output);
	}
	[784, 1047, 1319].forEach((f) =>
		tone(f, 0.4, { gain: 0.07 * k, type: 'triangle', delay: 0.1 }, output)
	);
	[1319, 1568, 2093, 2637].forEach((f, i) =>
		tone(f, 0.14, { gain: 0.035 * k, type: 'triangle', delay: 0.26 + i * 0.055 }, output)
	);
});

/** Medal: a whoosh as it falls and spins, a thump as it lands, the stamp, two bells. */
export const sfx5kMedal = momentSound((output, soft) => {
	const k = soft ? 0.5 : 1;
	noise(0.42, { freq: 500, to: 2200, gain: 0.045 * k, attack: 0.36 }, output);
	if (!soft) tone(150, 0.24, { to: 55, gain: 0.34, delay: 0.42 }, output);
	noise(0.07, { freq: 2200, gain: 0.1 * k, delay: 0.64 }, output);
	tone(330, 0.12, { to: 160, gain: 0.12 * k, delay: 0.64 }, output);
	bell(784, 0.7, 0.07 * k, output);
	bell(1175, 1.06, 0.06 * k, output);
});

/** A friend comes into the room: a soft two-note pop. */
export const sfxJoin = () => {
	tone(587, 0.1, { gain: 0.08, type: 'triangle' });
	tone(880, 0.16, { gain: 0.08, type: 'triangle', delay: 0.08 });
};

/** A podium step rises: lower for third, higher for first (i = 0, 1, 2). */
export const sfxStep = (i: number) =>
	tone([392, 494, 587][i] ?? 587, 0.3, {
		to: [523, 659, 784][i] ?? 784,
		gain: 0.07,
		type: 'triangle'
	});

/** A miss far away: a soft falling note, not a buzzer. */
// a hint's cost lands on the score: a soft step down
/** A street learned: a short rising note. */
export const sfxLearned = () => tone(520, 0.28, { to: 1040, gain: 0.08, type: 'triangle' });
export const sfxCost = () => tone(560, 0.22, { to: 400, gain: 0.06, type: 'sine' });
export const sfxFar = () => tone(330, 0.3, { to: 220, gain: 0.07, type: 'sine' });

export function vibrate(ms: number | number[]) {
	return sound.on && (navigator.vibrate?.(ms) ?? false);
}
