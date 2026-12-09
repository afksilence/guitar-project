import type {
  Channel,
  Chorus,
  Distortion,
  EQ3,
  FeedbackDelay,
  Filter,
  FMSynth,
  Gain,
  Limiter,
  MembraneSynth,
  MetalSynth,
  Meter,
  MonoSynth,
  NoiseSynth,
  PolySynth,
  Reverb,
  Sampler,
  Synth,
  Volume,
} from 'tone';
import { loadToneRuntime } from './toneRuntime';
import { BASS_CONFIGS, DRUM_KIT_CONFIGS, PIANO_CONFIGS } from './sounds';
import { GUITAR_STRINGS, TUNING } from '../data/chords';
import type {
  BassSoundName, ChannelEffects, ChannelEq, ChannelSends, DrumKitName, InstrumentName,
  PianoSoundName, SampleSetName, SamplerStatus,
} from './types';
import type { AutomationTarget } from '../core/model';

export type {
  BassSoundName, DrumKitName, InstrumentName, PianoSoundName,
  SampleSetName, SamplerStatus,
} from './types';

const volumes: Record<InstrumentName, number> = {
  guitar: 80,
  drums: 90,
  bass: 80,
  piano: 70,
};

const pans: Record<InstrumentName, number> = {
  guitar: 0,
  drums: 0,
  bass: 0,
  piano: 0,
};

const sends: Record<InstrumentName, ChannelSends> = {
  guitar: { reverb: 18, delay: 0 },
  drums: { reverb: 6, delay: 0 },
  bass: { reverb: 0, delay: 0 },
  piano: { reverb: 14, delay: 0 },
};

const eqSettings: Record<InstrumentName, ChannelEq> = {
  guitar: { low: 0, mid: 0, high: 0 },
  drums: { low: 0, mid: 0, high: 0 },
  bass: { low: 0, mid: 0, high: 0 },
  piano: { low: 0, mid: 0, high: 0 },
};

const effectSettings: Record<InstrumentName, ChannelEffects> = {
  guitar: { drive: 0, chorus: 0, filter: 100 },
  drums: { drive: 0, chorus: 0, filter: 100 },
  bass: { drive: 0, chorus: 0, filter: 100 },
  piano: { drive: 0, chorus: 0, filter: 100 },
};

let masterVolume = 100;

const channels = {} as Record<InstrumentName, Channel>;
const eqs = {} as Record<InstrumentName, EQ3>;
const meters = {} as Record<InstrumentName, Meter>;
const drives = {} as Record<InstrumentName, Distortion>;
const choruses = {} as Record<InstrumentName, Chorus>;
const channelFilters = {} as Record<InstrumentName, Filter>;
const reverbSends = {} as Record<InstrumentName, Gain>;
const delaySends = {} as Record<InstrumentName, Gain>;
const samplers: Record<SampleSetName, Sampler | null> = {
  steel: null,
  nylon: null,
};
const samplerStatus: Record<SampleSetName, SamplerStatus> = {
  steel: 'loading',
  nylon: 'loading',
};

type StatusListener = (status: SamplerStatus, set: SampleSetName) => void;
const statusListeners = new Set<StatusListener>();

let T: typeof import('tone') | null = null;
let ready = false;
let initPromise: Promise<void> | null = null;
let enabled = true;
let toneValue = 35;
let capo = 0;
let drumKit: DrumKitName = 'classic';
let bassSound: BassSoundName = 'analog';
let pianoSound: PianoSoundName = 'electric';
let activeSampler: SampleSetName = 'steel';
let connectedSampler: SampleSetName | null = null;

let master!: Volume;
let limiter!: Limiter;
let masterMeter!: Meter;
let reverb!: Reverb;
let delay!: FeedbackDelay;
let guitarGain!: Gain;
let guitarFilter!: Filter;
let clickSynth!: MembraneSynth;
let muteSynth!: NoiseSynth;
let snareFilter!: Filter;
let clapFilter!: Filter;
let kickSynth!: MembraneSynth;
let tomSynth!: MembraneSynth;
let snareNoise!: NoiseSynth;
let snareBody!: Synth;
let clapNoise!: NoiseSynth;
let hatSynth!: MetalSynth;
let crashSynth!: MetalSynth;
let bassSynth!: MonoSynth;
let pianoSynth!: PolySynth<FMSynth>;

function toneToFreq(tone: number): number {
  return 1500 * Math.pow(10000 / 1500, tone / 100);
}

/** 0…100 → 80…18 000 Гц: 100 соответствует почти открытому фильтру. */
export function effectFilterFreq(value: number): number {
  const safe = Math.min(100, Math.max(0, value));
  return 80 * Math.pow(18000 / 80, safe / 100);
}

function volumeToDb(value: number): number {
  return value <= 0 ? -Infinity : T!.gainToDb(value / 100);
}

function clamp(velocity: number): number {
  return Math.min(1, Math.max(0, velocity));
}

function jitter(amount: number): number {
  return (Math.random() * 2 - 1) * amount;
}

function canPlay(instrument: InstrumentName): boolean {
  return enabled && volumes[instrument] > 0;
}

function when(time?: number): number {
  return time ?? T!.now();
}

function withCapo(freq: number): number {
  return freq * Math.pow(2, capo / 12);
}

function notifyStatus(set: SampleSetName): void {
  statusListeners.forEach(listener => listener(samplerStatus[set], set));
}

/** Подписка на состояние загрузки сэмплов; сразу отдаёт текущее состояние активного набора. */
export function subscribeSamplerStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(samplerStatus[activeSampler], activeSampler);
  return () => { statusListeners.delete(listener); };
}

function connectActiveSampler(): void {
  if (!ready || !guitarGain) return;
  const sampler = samplers[activeSampler];
  if (!sampler) return;

  if (connectedSampler && connectedSampler !== activeSampler) {
    samplers[connectedSampler]?.disconnect();
  }
  if (connectedSampler !== activeSampler) {
    sampler.connect(guitarGain);
    connectedSampler = activeSampler;
  }
}

function createSampler(set: SampleSetName): Sampler {
  const baseUrl = `${import.meta.env.BASE_URL}samples/guitar-${set}/`;
  const sampler = new T!.Sampler({
    urls: Object.fromEntries(GUITAR_STRINGS.map(note => [note, `${note}.mp3`])),
    baseUrl,
    attack: 0,
    release: 0.1,
    onload: () => {
      samplerStatus[set] = 'ready';
      connectActiveSampler();
      notifyStatus(set);
    },
    onerror: () => {
      samplerStatus[set] = 'error';
      notifyStatus(set);
    },
  });
  return sampler;
}

function createNodes(): void {
  if (ready) return;
  ready = true;

  master = new T!.Volume(enabled ? volumeToDb(masterVolume) : -Infinity);
  const compressor = new T!.Compressor({
    threshold: -14,
    ratio: 3,
    attack: 0.003,
    release: 0.25,
  });
  limiter = new T!.Limiter(-1);
  masterMeter = new T!.Meter({ normalRange: false, smoothing: 0.82 });
  master.connect(compressor);
  compressor.connect(limiter);
  limiter.connect(masterMeter);
  limiter.toDestination();

  // Общие шины эффектов: посылы каналов идут параллельно сухому сигналу.
  reverb = new T!.Reverb({ decay: 2.4, preDelay: 0.01, wet: 1 }).connect(master);
  delay = new T!.FeedbackDelay({ delayTime: '8n', feedback: 0.3, wet: 1 }).connect(master);

  for (const name of ['guitar', 'drums', 'bass', 'piano'] as const) {
    channels[name] = new T!.Channel({
      volume: volumeToDb(volumes[name]),
      pan: pans[name],
    });

    const eq = eqSettings[name];
    eqs[name] = new T!.EQ3({
      low: eq.low,
      mid: eq.mid,
      high: eq.high,
      lowFrequency: 400,
      highFrequency: 2500,
    }).connect(master);

    // Инсерт-цепочка: перегруз → хорус → фильтр → эквалайзер.
    const fx = effectSettings[name];
    drives[name] = new T!.Distortion({
      distortion: fx.drive / 100,
      oversample: '2x',
      wet: fx.drive / 100,
    });
    choruses[name] = new T!.Chorus({
      frequency: 1.5,
      delayTime: 3.5,
      depth: 0.7,
      wet: fx.chorus / 100,
    }).start();
    channelFilters[name] = new T!.Filter({
      frequency: effectFilterFreq(fx.filter),
      type: 'lowpass',
      rolloff: -12,
    });
    channelFilters[name].Q.value = 0.7;

    channels[name].connect(drives[name]);
    drives[name].connect(choruses[name]);
    choruses[name].connect(channelFilters[name]);
    channelFilters[name].connect(eqs[name]);

    meters[name] = new T!.Meter({ normalRange: false, smoothing: 0.82 });
    eqs[name].connect(meters[name]);

    reverbSends[name] = new T!.Gain(sends[name].reverb / 100).connect(reverb);
    delaySends[name] = new T!.Gain(sends[name].delay / 100).connect(delay);
    channelFilters[name].connect(reverbSends[name]);
    channelFilters[name].connect(delaySends[name]);
  }

  guitarGain = new T!.Gain(3.5);
  guitarFilter = new T!.Filter(toneToFreq(toneValue), 'lowpass');
  guitarFilter.Q.value = 0.5;
  guitarGain.connect(guitarFilter);
  guitarFilter.connect(channels.guitar);

  samplers.steel = createSampler('steel');
  samplers.nylon = createSampler('nylon');
  connectActiveSampler();

  clickSynth = new T!.MembraneSynth({
    pitchDecay: 0.01,
    octaves: 1,
    oscillator: { type: 'square' },
    envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
  }).connect(master);

  muteSynth = new T!.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 },
  });
  const muteFilter = new T!.Filter(1600, 'bandpass');
  muteFilter.Q.value = 1.1;
  muteSynth.connect(muteFilter);
  muteFilter.connect(guitarGain);

  kickSynth = new T!.MembraneSynth({
    pitchDecay: 0.08,
    octaves: 6,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.1 },
  }).connect(channels.drums);

  tomSynth = new T!.MembraneSynth({
    pitchDecay: 0.1,
    octaves: 4,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.05 },
  }).connect(channels.drums);

  snareNoise = new T!.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.05 },
  });
  snareFilter = new T!.Filter(1800, 'bandpass');
  snareFilter.Q.value = 0.8;
  snareNoise.connect(snareFilter);
  snareFilter.connect(channels.drums);

  snareBody = new T!.Synth({
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.04 },
  }).connect(channels.drums);

  clapNoise = new T!.NoiseSynth({
    noise: { type: 'pink' },
    envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.04 },
  });
  clapFilter = new T!.Filter(1200, 'bandpass');
  clapFilter.Q.value = 1.4;
  clapNoise.connect(clapFilter);
  clapFilter.connect(channels.drums);

  hatSynth = new T!.MetalSynth({
    harmonicity: 5.1,
    modulationIndex: 6,
    resonance: 6000,
    octaves: 1.2,
    envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.02 },
  }).connect(channels.drums);
  hatSynth.frequency.value = 260;

  crashSynth = new T!.MetalSynth({
    harmonicity: 4.5,
    modulationIndex: 8,
    resonance: 4500,
    octaves: 1.6,
    envelope: { attack: 0.002, decay: 1.1, sustain: 0, release: 0.4 },
  }).connect(channels.drums);
  crashSynth.frequency.value = 180;

  bassSynth = new T!.MonoSynth({
    oscillator: { type: 'sawtooth' },
    envelope: { attack: 0.01, decay: 0.3, sustain: 0.2, release: 0.2 },
    filter: { Q: 1, type: 'lowpass', rolloff: -24 },
    filterEnvelope: {
      attack: 0.01,
      decay: 0.25,
      sustain: 0.1,
      release: 0.2,
      baseFrequency: 120,
      octaves: 3,
    },
  }).connect(channels.bass);

  pianoSynth = new T!.PolySynth(T!.FMSynth, {
    harmonicity: 2,
    modulationIndex: 1.6,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.005, decay: 1.2, sustain: 0.05, release: 0.8 },
    modulation: { type: 'sine' },
    modulationEnvelope: { attack: 0.005, decay: 0.4, sustain: 0, release: 0.2 },
  }).connect(channels.piano);

  applyDrumKit();
  applyBassSound();
  applyPianoSound();
}

function setEnvelope(
  target: { attack: unknown; decay: unknown; sustain: number; release: unknown },
  envelope: { attack: number; decay: number; sustain: number; release: number }
): void {
  target.attack = envelope.attack;
  target.decay = envelope.decay;
  target.sustain = envelope.sustain;
  target.release = envelope.release;
}

function applyDrumKit(): void {
  if (!ready) return;
  const config = DRUM_KIT_CONFIGS[drumKit];

  kickSynth.oscillator.type = config.kick.oscillator;
  kickSynth.pitchDecay = config.kick.pitchDecay;
  kickSynth.octaves = config.kick.octaves;
  kickSynth.envelope.decay = config.kick.decay;

  snareNoise.noise.type = config.snare.noise;
  snareFilter.frequency.value = config.snare.filterFrequency;
  snareFilter.Q.value = config.snare.filterQ;
  snareNoise.envelope.decay = config.snare.decay;
  snareBody.oscillator.type = config.snare.body;
  snareBody.envelope.decay = config.snare.bodyDecay;

  hatSynth.frequency.value = config.hat.frequency;
  hatSynth.harmonicity = config.hat.harmonicity;
  hatSynth.modulationIndex = config.hat.modulationIndex;
  hatSynth.resonance = config.hat.resonance;
  hatSynth.octaves = config.hat.octaves;
  hatSynth.envelope.decay = config.hat.decay;

  tomSynth.oscillator.type = config.tom.oscillator;
  tomSynth.pitchDecay = config.tom.pitchDecay;
  tomSynth.octaves = config.tom.octaves;
  tomSynth.envelope.decay = config.tom.decay;

  clapNoise.noise.type = config.clap.noise;
  clapFilter.frequency.value = config.clap.filterFrequency;
  clapFilter.Q.value = config.clap.filterQ;
  clapNoise.envelope.decay = config.clap.decay;

  crashSynth.frequency.value = config.crash.frequency;
  crashSynth.harmonicity = config.crash.harmonicity;
  crashSynth.modulationIndex = config.crash.modulationIndex;
  crashSynth.resonance = config.crash.resonance;
  crashSynth.octaves = config.crash.octaves;
  crashSynth.envelope.decay = config.crash.decay;
}

function applyBassSound(): void {
  if (!ready) return;
  const config = BASS_CONFIGS[bassSound];
  bassSynth.oscillator.type = config.oscillator;
  setEnvelope(bassSynth.envelope, config.envelope);
  bassSynth.filter.Q.value = config.filterQ;
  bassSynth.filterEnvelope.baseFrequency = config.filterEnvelope.baseFrequency;
  bassSynth.filterEnvelope.octaves = config.filterEnvelope.octaves;
  setEnvelope(bassSynth.filterEnvelope, config.filterEnvelope);
}

function applyPianoSound(): void {
  if (!ready) return;
  const config = PIANO_CONFIGS[pianoSound];
  pianoSynth.set({
    harmonicity: config.harmonicity,
    modulationIndex: config.modulationIndex,
    oscillator: { type: config.oscillator },
    envelope: config.envelope,
    modulationEnvelope: config.modulationEnvelope,
  });
}

/**
 * Загружает Tone.js и создаёт граф только после первого действия пользователя.
 * Повторные вызовы возвращают тот же promise.
 */
export function ensureAudioRuntime(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      T = await loadToneRuntime();
      createNodes();
      if (T.getContext().state !== 'running') await T.start();
    })();
  }
  return initPromise;
}

export function setTone(tone: number): void {
  toneValue = tone;
  if (ready) guitarFilter.frequency.rampTo(toneToFreq(tone), 0.05);
}

export function setInstrumentVolume(instrument: InstrumentName, value: number): void {
  volumes[instrument] = value;
  if (ready) channels[instrument].volume.rampTo(volumeToDb(value), 0.02);
}

export function setInstrumentPan(instrument: InstrumentName, value: number): void {
  pans[instrument] = Math.min(1, Math.max(-1, value));
  if (ready) channels[instrument].pan.rampTo(pans[instrument], 0.03);
}

export function setInstrumentSend(
  instrument: InstrumentName,
  send: keyof ChannelSends,
  value: number
): void {
  sends[instrument][send] = Math.min(100, Math.max(0, value));
  if (!ready) return;
  const node = send === 'reverb' ? reverbSends[instrument] : delaySends[instrument];
  node.gain.rampTo(sends[instrument][send] / 100, 0.03);
}

export function setInstrumentEq(
  instrument: InstrumentName,
  band: keyof ChannelEq,
  value: number
): void {
  const safe = Math.min(12, Math.max(-12, value));
  eqSettings[instrument][band] = safe;
  if (ready) eqs[instrument][band].rampTo(safe, 0.03);
}

export function setInstrumentEffect(
  instrument: InstrumentName,
  effect: keyof ChannelEffects,
  value: number
): void {
  const safe = Math.min(100, Math.max(0, value));
  effectSettings[instrument][effect] = safe;
  if (!ready) return;

  if (effect === 'drive') {
    drives[instrument].distortion = safe / 100;
    drives[instrument].wet.rampTo(safe / 100, 0.03);
  } else if (effect === 'chorus') {
    choruses[instrument].wet.rampTo(safe / 100, 0.05);
  } else {
    channelFilters[instrument].frequency.rampTo(effectFilterFreq(safe), 0.05);
  }
}

/** Громкость автоматизации в дБ: 0 не должно давать -Infinity в Web Audio. */
function automationDb(value: number): number {
  return value <= 0 ? -60 : 20 * Math.log10(Math.max(0, value) / 100);
}

/**
 * Применяет точку автоматизации к каналу.
 * Вызывается из плеера на каждом шаге, поэтому значения плавно едут за огибающей.
 */
export function applyAutomationValue(
  instrument: InstrumentName,
  target: AutomationTarget,
  value: number,
  time?: number
): void {
  if (!ready || !T) return;
  const at = time ?? T.now();
  const safe = Math.min(100, Math.max(0, value));
  if (target === 'volume') {
    channels[instrument].volume.linearRampToValueAtTime(automationDb(value), at);
  } else if (target === 'pan') {
    channels[instrument].pan.linearRampToValueAtTime(Math.min(1, Math.max(-1, value)), at);
  } else if (target === 'reverb') {
    reverbSends[instrument].gain.linearRampToValueAtTime(safe / 100, at);
  } else if (target === 'delay') {
    delaySends[instrument].gain.linearRampToValueAtTime(safe / 100, at);
  } else if (target === 'drive') {
    drives[instrument].distortion = safe / 100;
    drives[instrument].wet.linearRampToValueAtTime(safe / 100, at);
  } else if (target === 'chorus') {
    choruses[instrument].wet.linearRampToValueAtTime(safe / 100, at);
  } else {
    channelFilters[instrument].frequency.linearRampToValueAtTime(effectFilterFreq(safe), at);
  }
}

/** Возвращает каналы к ручным настройкам микшера после остановки. */
export function restoreMixerSettings(): void {
  if (!ready) return;
  for (const name of ['guitar', 'drums', 'bass', 'piano'] as const) {
    channels[name].volume.rampTo(volumeToDb(volumes[name]), 0.05);
    channels[name].pan.rampTo(pans[name], 0.05);
    reverbSends[name].gain.rampTo(sends[name].reverb / 100, 0.05);
    delaySends[name].gain.rampTo(sends[name].delay / 100, 0.05);
    channelFilters[name].frequency.rampTo(effectFilterFreq(effectSettings[name].filter), 0.05);
  }
}

export function setMasterVolume(value: number): void {
  masterVolume = Math.min(100, Math.max(0, value));
  if (ready && enabled) master.volume.rampTo(volumeToDb(masterVolume), 0.03);
}

function meterLevel(meter: Meter): number {
  const raw = meter.getValue();
  const db = Array.isArray(raw) ? Math.max(...raw) : raw;
  // Шкала −60…0 дБ: линейная громкость слишком мала для наглядного индикатора.
  return Number.isFinite(db) ? Math.min(1, Math.max(0, (db + 60) / 60)) : 0;
}

/** Уровни каналов 0…1 для индикаторов микшера. */
export function getChannelLevels(): Record<InstrumentName, number> {
  const levels: Record<InstrumentName, number> = { guitar: 0, drums: 0, bass: 0, piano: 0 };
  if (!ready || !T) return levels;

  for (const name of ['guitar', 'drums', 'bass', 'piano'] as const) {
    levels[name] = meterLevel(meters[name]);
  }
  return levels;
}

/** Уровень мастер-шины после компрессора и лимитера. */
export function getMasterLevel(): number {
  if (!ready || !T) return 0;
  return meterLevel(masterMeter);
}

export function setAudioEnabled(value: boolean): void {
  enabled = value;
  if (ready) master.volume.rampTo(value ? volumeToDb(masterVolume) : -Infinity, 0.02);
}

export function setCapo(semitones: number): void {
  capo = Math.min(12, Math.max(0, Math.round(semitones)));
}

export function setDrumKit(value: DrumKitName): void {
  if (!DRUM_KIT_CONFIGS[value]) return;
  drumKit = value;
  applyDrumKit();
}

export function setBassSound(value: BassSoundName): void {
  if (!BASS_CONFIGS[value]) return;
  bassSound = value;
  applyBassSound();
}

export function setPianoSound(value: PianoSoundName): void {
  if (!PIANO_CONFIGS[value]) return;
  pianoSound = value;
  applyPianoSound();
}

export function setSampleSet(set: SampleSetName): void {
  activeSampler = set;
  connectActiveSampler();
  notifyStatus(set);
}

export async function playStrum(
  frets: (number | null)[],
  direction: 'down' | 'up',
  velocity = 1,
  time?: number
): Promise<void> {
  if (!canPlay('guitar')) return;
  await ensureAudioRuntime();

  const sampler = samplers[activeSampler];
  if (!sampler || samplerStatus[activeSampler] !== 'ready') return;

  const start = Math.max(when(time), T!.now() + 0.02);
  const order = direction === 'down' ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2];
  const stepTime = direction === 'down' ? 0.022 : 0.016;
  let index = 0;

  for (const string of order) {
    const fret = frets[string];
    if (fret === null || fret === undefined) continue;

    const baseFreq = TUNING[string] * Math.pow(2, fret / 12);
    const freq = withCapo(baseFreq) * Math.pow(2, jitter(5) / 1200);
    const at = start + index * stepTime + jitter(0.005);
    const level = clamp(velocity) * 0.7 * (string < 2 ? 0.85 : 1) * (0.9 + Math.random() * 0.2);

    sampler.triggerAttack(freq, at, clamp(level));
    index++;
  }
}

export async function playMute(velocity = 0.75, time?: number): Promise<void> {
  if (!canPlay('guitar')) return;
  await ensureAudioRuntime();
  muteSynth.triggerAttackRelease(0.06, when(time), clamp(velocity));
}

export async function playClick(accent = false, time?: number): Promise<void> {
  await ensureAudioRuntime();
  clickSynth.triggerAttackRelease(
    accent ? 'C6' : 'C5',
    '32n',
    when(time),
    accent ? 0.14 : 0.08
  );
}

export async function playKick(velocity = 1, time?: number): Promise<void> {
  if (!canPlay('drums')) return;
  await ensureAudioRuntime();
  kickSynth.triggerAttackRelease('C1', '8n', when(time), clamp(velocity));
}

export async function playSnare(velocity = 1, time?: number): Promise<void> {
  if (!canPlay('drums')) return;
  await ensureAudioRuntime();
  const at = when(time);
  snareNoise.triggerAttackRelease('16n', at, clamp(velocity));
  snareBody.triggerAttackRelease('C3', '16n', at, clamp(velocity) * 0.35);
}

export async function playHihat(velocity = 1, time?: number): Promise<void> {
  if (!canPlay('drums')) return;
  await ensureAudioRuntime();
  hatSynth.triggerAttackRelease('C5', '32n', when(time), clamp(velocity) * 0.5);
}

export async function playTom(velocity = 1, time?: number): Promise<void> {
  if (!canPlay('drums')) return;
  await ensureAudioRuntime();
  tomSynth.triggerAttackRelease('G2', '8n', when(time), clamp(velocity) * 0.9);
}

export async function playClap(velocity = 1, time?: number): Promise<void> {
  if (!canPlay('drums')) return;
  await ensureAudioRuntime();
  clapNoise.triggerAttackRelease('16n', when(time), clamp(velocity) * 0.9);
}

export async function playCrash(velocity = 1, time?: number): Promise<void> {
  if (!canPlay('drums')) return;
  await ensureAudioRuntime();
  crashSynth.triggerAttackRelease('C4', '2n', when(time), clamp(velocity) * 0.5);
}

export async function playBass(
  freq: number,
  velocity = 1,
  time?: number,
  duration: string | number = '8n'
): Promise<void> {
  if (!canPlay('bass')) return;
  await ensureAudioRuntime();
  bassSynth.triggerAttackRelease(withCapo(freq), duration, when(time), clamp(velocity));
}

export async function playPiano(
  freq: number,
  velocity = 1,
  time?: number,
  duration: string | number = '2n'
): Promise<void> {
  if (!canPlay('piano')) return;
  await ensureAudioRuntime();
  pianoSynth.triggerAttackRelease(withCapo(freq), duration, when(time), clamp(velocity));
}
