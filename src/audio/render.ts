import { GUITAR_STRINGS, TUNING } from '../data/chords';
import { midiToFreq } from '../core/music';
import type { AutomationLane, DrumHit, TimelineEvent, TrackKind } from '../core/model';
import { PPQ, TICKS_PER_SIXTEENTH } from '../core/time';
import { sampleAutomation } from '../core/automation';
import { BASS_CONFIGS, DRUM_KIT_CONFIGS, PIANO_CONFIGS } from './sounds';
import { effectFilterFreq } from './engine';
import { loadToneRuntime } from './toneRuntime';
import type { AudioSettings, InstrumentName } from './types';
import { encodeWav } from './wav';

type ToneModule = typeof import('tone');

export interface RenderOptions {
  project: {
    bpm: number;
    swing: number;
  };
  audio: AudioSettings;
  events: TimelineEvent[];
  lengthTicks: number;
  /** Дорожка → инструмент: нужна, чтобы понять, каким голосом играть событие. */
  trackKinds: Record<string, TrackKind>;
  /** Слышимость дорожек с учётом mute/solo. */
  audible: Record<string, boolean>;
  /** Включён ли инструмент в проекте. */
  enabled: Record<InstrumentName, boolean>;
  /** Для экспорта стема: оставить только этот инструмент. */
  soloInstrument?: InstrumentName;
  /** Огибающие громкости, панорамы, посылов и фильтра. */
  automation?: AutomationLane[];
}

/** Хвост для реверба и затухания нот. */
const TAIL_SECONDS = 3;
/** Предохранитель от рендера бесконечно длинной песни. */
const MAX_SECONDS = 15 * 60;

const INSTRUMENTS: InstrumentName[] = ['guitar', 'drums', 'bass', 'piano'];

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function jitter(amount: number): number {
  return (Math.random() * 2 - 1) * amount;
}

/**
 * Свинг как в Tone.Transport: смещаем всё, что не попадает на четверть,
 * на синусоидальную величину вплоть до 1/3 восьмой (160 тиков при PPQ 480).
 */
function swingOffsetTicks(tick: number, swingPercent: number): number {
  if (swingPercent <= 0 || tick % PPQ === 0) return 0;
  const progress = (tick % PPQ) / PPQ;
  return (160 * (swingPercent / 100)) * Math.sin(progress * Math.PI);
}

function noteSeconds(ticks: number, secondsPerTick: number): number {
  return Math.max(0.05, ticks * secondsPerTick);
}

/**
 * Офлайн-рендер музыки в WAV.
 *
 * Строит тот же граф, что и живой движок (каналы, EQ, посылы, мастер-лимитер),
 * но в OfflineAudioContext и с прямым планированием событий по секундам.
 * Гитара рендерится теми же сэмплами, что и воспроизведение.
 */
export async function renderToWav(options: RenderOptions): Promise<Blob> {
  const Tone = await loadToneRuntime();
  const {
    project, audio, events, lengthTicks, trackKinds, audible, enabled, soloInstrument,
    automation = [],
  } = options;

  const secondsPerTick = 60 / (project.bpm * PPQ);
  const duration = Math.min(
    MAX_SECONDS,
    Math.max(1, lengthTicks * secondsPerTick + TAIL_SECONDS)
  );

  const scheduled = events.filter(event => {
    const kind = trackKinds[event.trackId];
    if (!kind || !enabled[kind]) return false;
    if (audible[event.trackId] === false) return false;
    if (soloInstrument && kind !== soloInstrument) return false;
    return event.startTick >= 0 && event.startTick < lengthTicks;
  });

  const buffer = await Tone.Offline(async () => {
    const graph = buildGraph(Tone, audio, project.bpm);
    const hardness = 0.3 + 0.7 * (audio.hardness / 100);
    const capoFactor = Math.pow(2, audio.capo / 12);
    scheduleAutomation(Tone, graph, automation, secondsPerTick, lengthTicks, soloInstrument);

    let sampler: InstanceType<ToneModule['Sampler']> | null = null;
    if (!soloInstrument || soloInstrument === 'guitar') {
      const baseUrl = `${import.meta.env.BASE_URL}samples/guitar-${audio.sampleSet}/`;
      sampler = new Tone.Sampler({
        urls: Object.fromEntries(GUITAR_STRINGS.map(note => [note, `${note}.mp3`])),
        baseUrl,
        attack: 0,
        release: 0.1,
      }).connect(graph.guitarGain);
      // Ждём декодирования сэмплов в офлайн-контексте.
      await Tone.loaded();
    }

    const scheduleAt = (event: TimelineEvent): number => {
      const shifted = event.startTick + swingOffsetTicks(event.startTick, project.swing);
      return Math.max(0, shifted * secondsPerTick);
    };

    for (const event of scheduled) {
      const kind = trackKinds[event.trackId];
      const at = scheduleAt(event);
      const velocity = clamp01(event.velocity);

      if (kind === 'guitar' && event.data.type === 'chord') {
        if (!sampler) continue;
        const data = event.data;
        const frets = data.frets;
        const order = data.strum === 'down' ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2];
        const stepTime = data.strum === 'down' ? 0.022 : 0.016;
        let index = 0;
        for (const string of order) {
          const fret = frets[string];
          if (fret === null || fret === undefined) continue;
          const base = TUNING[string] * Math.pow(2, fret / 12);
          const freq = base * capoFactor * Math.pow(2, jitter(5) / 1200);
          const level = clamp01(velocity * hardness) * 0.7
            * (string < 2 ? 0.85 : 1)
            * (0.9 + Math.random() * 0.2);
          const stringAt = Math.max(0, at + index * stepTime + jitter(0.005));
          sampler.triggerAttack(freq, stringAt, level);
          index++;
        }
      } else if (kind === 'guitar' && event.data.type === 'mute') {
        graph.muteSynth.triggerAttackRelease(0.06, at, clamp01(velocity * hardness));
      } else if (kind === 'drums' && event.data.type === 'drum') {
        playDrum(graph, event.data.hit, at, velocity);
      } else if (kind === 'bass' && event.data.type === 'note') {
        graph.bassSynth.triggerAttackRelease(
          midiToFreq(event.data.midi) * capoFactor,
          noteSeconds(event.durationTicks, secondsPerTick),
          at,
          velocity
        );
      } else if (kind === 'piano' && event.data.type === 'note') {
        graph.pianoSynth.triggerAttackRelease(
          midiToFreq(event.data.midi) * capoFactor,
          noteSeconds(event.durationTicks, secondsPerTick),
          at,
          velocity
        );
      }
    }
  }, duration, 2, 44100);

  const rendered = buffer.get();
  if (!rendered) throw new Error('Офлайн-рендер вернул пустой буфер');

  const channels: Float32Array[] = [];
  for (let channel = 0; channel < rendered.numberOfChannels; channel++) {
    channels.push(rendered.getChannelData(channel));
  }

  const wav = encodeWav(channels, rendered.sampleRate);
  return new Blob([wav], { type: 'audio/wav' });
}

interface RenderGraph {
  channels: Record<InstrumentName, InstanceType<ToneModule['Channel']>>;
  reverbSends: Record<InstrumentName, InstanceType<ToneModule['Gain']>>;
  delaySends: Record<InstrumentName, InstanceType<ToneModule['Gain']>>;
  channelFilters: Record<InstrumentName, InstanceType<ToneModule['Filter']>>;
  drives: Record<InstrumentName, InstanceType<ToneModule['Distortion']>>;
  choruses: Record<InstrumentName, InstanceType<ToneModule['Chorus']>>;
  guitarGain: InstanceType<ToneModule['Gain']>;
  muteSynth: InstanceType<ToneModule['NoiseSynth']>;
  kickSynth: InstanceType<ToneModule['MembraneSynth']>;
  tomSynth: InstanceType<ToneModule['MembraneSynth']>;
  snareNoise: InstanceType<ToneModule['NoiseSynth']>;
  snareBody: InstanceType<ToneModule['Synth']>;
  clapNoise: InstanceType<ToneModule['NoiseSynth']>;
  hatSynth: InstanceType<ToneModule['MetalSynth']>;
  crashSynth: InstanceType<ToneModule['MetalSynth']>;
  bassSynth: InstanceType<ToneModule['MonoSynth']>;
  pianoSynth: InstanceType<ToneModule['PolySynth']>;
}

function buildGraph(Tone: ToneModule, audio: AudioSettings, bpm: number): RenderGraph {
  const master = new Tone.Volume(Tone.gainToDb(Math.max(0, audio.masterVolume) / 100));
  const compressor = new Tone.Compressor({
    threshold: -14,
    ratio: 3,
    attack: 0.003,
    release: 0.25,
  });
  const limiter = new Tone.Limiter(-1);
  master.connect(compressor);
  compressor.connect(limiter);
  limiter.toDestination();

  const reverb = new Tone.Reverb({ decay: 2.4, preDelay: 0.01, wet: 1 }).connect(master);
  const delay = new Tone.FeedbackDelay({
    delayTime: (60 / bpm) / 2,
    feedback: 0.3,
    wet: 1,
  }).connect(master);

  const channels = {} as Record<InstrumentName, InstanceType<ToneModule['Channel']>>;
  const reverbSends = {} as Record<InstrumentName, InstanceType<ToneModule['Gain']>>;
  const delaySends = {} as Record<InstrumentName, InstanceType<ToneModule['Gain']>>;
  const channelFilters = {} as Record<InstrumentName, InstanceType<ToneModule['Filter']>>;
  const drives = {} as Record<InstrumentName, InstanceType<ToneModule['Distortion']>>;
  const choruses = {} as Record<InstrumentName, InstanceType<ToneModule['Chorus']>>;
  for (const name of INSTRUMENTS) {
    const channel = new Tone.Channel({
      volume: Tone.gainToDb(Math.max(0, audio.volumes[name]) / 100),
      pan: audio.pans[name],
    });
    const eq = audio.eq[name];
    const eqNode = new Tone.EQ3({
      low: eq.low,
      mid: eq.mid,
      high: eq.high,
      lowFrequency: 400,
      highFrequency: 2500,
    }).connect(master);

    // Тот же инсерт, что и в живом движке.
    const fx = audio.effects[name];
    const drive = new Tone.Distortion({
      distortion: fx.drive / 100,
      oversample: '2x',
      wet: fx.drive / 100,
    });
    const chorus = new Tone.Chorus({
      frequency: 1.5,
      delayTime: 3.5,
      depth: 0.7,
      wet: fx.chorus / 100,
    }).start();
    const channelFilter = new Tone.Filter({
      frequency: effectFilterFreq(fx.filter),
      type: 'lowpass',
      rolloff: -12,
    });
    channelFilter.Q.value = 0.7;

    channel.connect(drive);
    drive.connect(chorus);
    chorus.connect(channelFilter);
    channelFilter.connect(eqNode);

    reverbSends[name] = new Tone.Gain(audio.sends[name].reverb / 100).connect(reverb);
    delaySends[name] = new Tone.Gain(audio.sends[name].delay / 100).connect(delay);
    channelFilter.connect(reverbSends[name]);
    channelFilter.connect(delaySends[name]);

    channels[name] = channel;
    channelFilters[name] = channelFilter;
    drives[name] = drive;
    choruses[name] = chorus;
  }

  const guitarGain = new Tone.Gain(3.5);
  const guitarFilter = new Tone.Filter(toneToFreq(audio.tone), 'lowpass');
  guitarFilter.Q.value = 0.5;
  guitarGain.connect(guitarFilter);
  guitarFilter.connect(channels.guitar);

  const muteSynth = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 },
  });
  const muteFilter = new Tone.Filter(1600, 'bandpass');
  muteFilter.Q.value = 1.1;
  muteSynth.connect(muteFilter);
  muteFilter.connect(guitarGain);

  const kit = DRUM_KIT_CONFIGS[audio.drumKit];

  const kickSynth = new Tone.MembraneSynth({
    pitchDecay: kit.kick.pitchDecay,
    octaves: kit.kick.octaves,
    oscillator: { type: kit.kick.oscillator },
    envelope: { attack: 0.001, decay: kit.kick.decay, sustain: 0, release: 0.1 },
  }).connect(channels.drums);

  const tomSynth = new Tone.MembraneSynth({
    pitchDecay: kit.tom.pitchDecay,
    octaves: kit.tom.octaves,
    oscillator: { type: kit.tom.oscillator },
    envelope: { attack: 0.001, decay: kit.tom.decay, sustain: 0, release: 0.05 },
  }).connect(channels.drums);

  const snareNoise = new Tone.NoiseSynth({
    noise: { type: kit.snare.noise },
    envelope: { attack: 0.001, decay: kit.snare.decay, sustain: 0, release: 0.05 },
  });
  const snareFilter = new Tone.Filter(kit.snare.filterFrequency, 'bandpass');
  snareFilter.Q.value = kit.snare.filterQ;
  snareNoise.connect(snareFilter);
  snareFilter.connect(channels.drums);

  const snareBody = new Tone.Synth({
    oscillator: { type: kit.snare.body },
    envelope: { attack: 0.001, decay: kit.snare.bodyDecay, sustain: 0, release: 0.04 },
  }).connect(channels.drums);

  const clapNoise = new Tone.NoiseSynth({
    noise: { type: kit.clap.noise },
    envelope: { attack: 0.001, decay: kit.clap.decay, sustain: 0, release: 0.04 },
  });
  const clapFilter = new Tone.Filter(kit.clap.filterFrequency, 'bandpass');
  clapFilter.Q.value = kit.clap.filterQ;
  clapNoise.connect(clapFilter);
  clapFilter.connect(channels.drums);

  const hatSynth = new Tone.MetalSynth({
    harmonicity: kit.hat.harmonicity,
    modulationIndex: kit.hat.modulationIndex,
    resonance: kit.hat.resonance,
    octaves: kit.hat.octaves,
    envelope: { attack: 0.001, decay: kit.hat.decay, sustain: 0, release: 0.02 },
  }).connect(channels.drums);
  hatSynth.frequency.value = kit.hat.frequency;

  const crashSynth = new Tone.MetalSynth({
    harmonicity: kit.crash.harmonicity,
    modulationIndex: kit.crash.modulationIndex,
    resonance: kit.crash.resonance,
    octaves: kit.crash.octaves,
    envelope: { attack: 0.002, decay: kit.crash.decay, sustain: 0, release: 0.4 },
  }).connect(channels.drums);
  crashSynth.frequency.value = kit.crash.frequency;

  const bass = BASS_CONFIGS[audio.bassSound];
  const bassSynth = new Tone.MonoSynth({
    oscillator: { type: bass.oscillator },
    envelope: bass.envelope,
    filter: { Q: bass.filterQ, type: 'lowpass', rolloff: -24 },
    filterEnvelope: bass.filterEnvelope,
  }).connect(channels.bass);

  const piano = PIANO_CONFIGS[audio.pianoSound];
  const pianoSynth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: piano.harmonicity,
    modulationIndex: piano.modulationIndex,
    oscillator: { type: piano.oscillator },
    envelope: piano.envelope,
    modulation: { type: 'sine' },
    modulationEnvelope: piano.modulationEnvelope,
  }).connect(channels.piano);

  return {
    channels,
    reverbSends,
    delaySends,
    channelFilters,
    drives,
    choruses,
    guitarGain,
    muteSynth,
    kickSynth,
    tomSynth,
    snareNoise,
    snareBody,
    clapNoise,
    hatSynth,
    crashSynth,
    bassSynth,
    pianoSynth,
  };
}

/**
 * Раскладывает огибающие по офлайн-времени теми же шагами 1/16,
 * что и живой клок. Между шагами параметры едут линейно.
 */
function scheduleAutomation(
  Tone: ToneModule,
  graph: RenderGraph,
  automation: AutomationLane[],
  secondsPerTick: number,
  lengthTicks: number,
  soloInstrument?: InstrumentName
): void {
  const frames = Math.ceil(lengthTicks / TICKS_PER_SIXTEENTH);
  for (const lane of automation) {
    if (lane.points.length === 0) continue;
    if (soloInstrument && lane.kind !== soloInstrument) continue;

    const channel = graph.channels[lane.kind];
    const filter = graph.channelFilters[lane.kind];
    const reverbSend = graph.reverbSends[lane.kind];
    const delaySend = graph.delaySends[lane.kind];
    const drive = graph.drives[lane.kind];
    const chorus = graph.choruses[lane.kind];

    for (let frame = 0; frame <= frames; frame++) {
      const tick = Math.min(lengthTicks, frame * TICKS_PER_SIXTEENTH);
      const value = sampleAutomation(lane.target, lane.points, tick);
      if (value === null) continue;
      const at = tick * secondsPerTick;
      const safe = Math.min(100, Math.max(0, value));

      if (lane.target === 'volume') {
        const db = value <= 0 ? -60 : Tone.gainToDb(Math.max(0, value) / 100);
        channel.volume.linearRampToValueAtTime(db, at);
      } else if (lane.target === 'pan') {
        channel.pan.linearRampToValueAtTime(Math.min(1, Math.max(-1, value)), at);
      } else if (lane.target === 'reverb') {
        reverbSend.gain.linearRampToValueAtTime(safe / 100, at);
      } else if (lane.target === 'delay') {
        delaySend.gain.linearRampToValueAtTime(safe / 100, at);
      } else if (lane.target === 'drive') {
        drive.distortion = safe / 100;
        drive.wet.linearRampToValueAtTime(safe / 100, at);
      } else if (lane.target === 'chorus') {
        chorus.wet.linearRampToValueAtTime(safe / 100, at);
      } else {
        filter.frequency.linearRampToValueAtTime(effectFilterFreq(safe), at);
      }
    }
  }
}

function playDrum(graph: RenderGraph, hit: DrumHit, at: number, velocity: number): void {
  const v = clamp01(velocity);
  if (hit === 'kick') graph.kickSynth.triggerAttackRelease('C1', 0.25, at, v);
  else if (hit === 'snare') {
    graph.snareNoise.triggerAttackRelease(0.12, at, v);
    graph.snareBody.triggerAttackRelease('C3', 0.12, at, v * 0.35);
  } else if (hit === 'hihat') {
    graph.hatSynth.triggerAttackRelease('C5', 0.05, at, v * 0.5);
  } else if (hit === 'tom') {
    graph.tomSynth.triggerAttackRelease('G2', 0.25, at, v * 0.9);
  } else if (hit === 'clap') {
    graph.clapNoise.triggerAttackRelease(0.12, at, v * 0.9);
  } else {
    graph.crashSynth.triggerAttackRelease('C4', 1, at, v * 0.5);
  }
}

/** Та же кривая тона гитары, что и в живом движке. */
export function toneToFreq(tone: number): number {
  return 1500 * Math.pow(10000 / 1500, tone / 100);
}
