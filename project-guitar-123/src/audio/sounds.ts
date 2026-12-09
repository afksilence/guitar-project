import type { BassSoundName, DrumKitName, PianoSoundName, SampleSetName } from './types';

export interface SoundOption<T extends string> {
  id: T;
  label: string;
}

type OscType = 'sine' | 'triangle' | 'square' | 'sawtooth';
type NoiseType = 'white' | 'pink' | 'brown';

interface EnvelopeConfig {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

export interface DrumKitConfig {
  kick: { oscillator: OscType; pitchDecay: number; octaves: number; decay: number };
  snare: {
    noise: NoiseType; filterFrequency: number; filterQ: number;
    body: OscType; bodyDecay: number; decay: number;
  };
  hat: {
    frequency: number; harmonicity: number; modulationIndex: number;
    resonance: number; octaves: number; decay: number;
  };
  tom: { oscillator: OscType; pitchDecay: number; octaves: number; decay: number };
  clap: { noise: NoiseType; filterFrequency: number; filterQ: number; decay: number };
  crash: {
    frequency: number; harmonicity: number; modulationIndex: number;
    resonance: number; octaves: number; decay: number;
  };
}

export interface BassConfig {
  oscillator: OscType;
  envelope: EnvelopeConfig;
  filterQ: number;
  filterEnvelope: EnvelopeConfig & { baseFrequency: number; octaves: number };
}

export interface PianoConfig {
  harmonicity: number;
  modulationIndex: number;
  oscillator: OscType;
  envelope: EnvelopeConfig;
  modulationEnvelope: EnvelopeConfig;
}

export const SAMPLE_SETS: SoundOption<SampleSetName>[] = [
  { id: 'steel', label: 'Сталь (акустика)' },
  { id: 'nylon', label: 'Нейлон (классика)' },
];

export const DRUM_KITS: SoundOption<DrumKitName>[] = [
  { id: 'classic', label: 'Классика' },
  { id: 'electro', label: 'Электро' },
  { id: 'lofi', label: 'Лофти' },
  { id: 'jazz', label: 'Джаз' },
];

export const BASS_SOUNDS: SoundOption<BassSoundName>[] = [
  { id: 'analog', label: 'Аналог' },
  { id: 'round', label: 'Мягкий' },
  { id: 'punch', label: 'Панч' },
  { id: 'upright', label: 'Контрабас' },
];

export const PIANO_SOUNDS: SoundOption<PianoSoundName>[] = [
  { id: 'electric', label: 'Электрико' },
  { id: 'soft', label: 'Мягкое' },
  { id: 'bright', label: 'Яркое' },
  { id: 'harpsichord', label: 'Клавесин' },
];

export const DRUM_KIT_CONFIGS: Record<DrumKitName, DrumKitConfig> = {
  classic: {
    kick: { oscillator: 'sine', pitchDecay: 0.08, octaves: 6, decay: 0.4 },
    snare: { noise: 'white', filterFrequency: 1800, filterQ: 0.8, body: 'triangle', bodyDecay: 0.12, decay: 0.18 },
    hat: { frequency: 260, harmonicity: 5.1, modulationIndex: 6, resonance: 6000, octaves: 1.2, decay: 0.06 },
    tom: { oscillator: 'sine', pitchDecay: 0.1, octaves: 4, decay: 0.25 },
    clap: { noise: 'pink', filterFrequency: 1200, filterQ: 1.4, decay: 0.12 },
    crash: { frequency: 180, harmonicity: 4.5, modulationIndex: 8, resonance: 4500, octaves: 1.6, decay: 1.1 },
  },
  electro: {
    kick: { oscillator: 'square', pitchDecay: 0.02, octaves: 4, decay: 0.22 },
    snare: { noise: 'white', filterFrequency: 3200, filterQ: 1.2, body: 'square', bodyDecay: 0.07, decay: 0.11 },
    hat: { frequency: 420, harmonicity: 8, modulationIndex: 10, resonance: 8000, octaves: 1, decay: 0.035 },
    tom: { oscillator: 'square', pitchDecay: 0.03, octaves: 3, decay: 0.14 },
    clap: { noise: 'white', filterFrequency: 2200, filterQ: 2, decay: 0.08 },
    crash: { frequency: 260, harmonicity: 6, modulationIndex: 12, resonance: 6500, octaves: 1.2, decay: 0.6 },
  },
  lofi: {
    kick: { oscillator: 'triangle', pitchDecay: 0.14, octaves: 5, decay: 0.55 },
    snare: { noise: 'brown', filterFrequency: 900, filterQ: 0.6, body: 'sine', bodyDecay: 0.18, decay: 0.22 },
    hat: { frequency: 170, harmonicity: 3.5, modulationIndex: 4, resonance: 3200, octaves: 1.5, decay: 0.09 },
    tom: { oscillator: 'triangle', pitchDecay: 0.16, octaves: 3, decay: 0.4 },
    clap: { noise: 'brown', filterFrequency: 800, filterQ: 0.8, decay: 0.16 },
    crash: { frequency: 110, harmonicity: 3, modulationIndex: 5, resonance: 2800, octaves: 2, decay: 1.4 },
  },
  jazz: {
    kick: { oscillator: 'sine', pitchDecay: 0.03, octaves: 3, decay: 0.2 },
    snare: { noise: 'white', filterFrequency: 2600, filterQ: 0.5, body: 'triangle', bodyDecay: 0.08, decay: 0.13 },
    hat: { frequency: 520, harmonicity: 7, modulationIndex: 9, resonance: 9000, octaves: 0.8, decay: 0.045 },
    tom: { oscillator: 'sine', pitchDecay: 0.06, octaves: 3, decay: 0.2 },
    clap: { noise: 'pink', filterFrequency: 1600, filterQ: 1, decay: 0.09 },
    crash: { frequency: 300, harmonicity: 5, modulationIndex: 10, resonance: 7000, octaves: 1.4, decay: 0.9 },
  },
};

export const BASS_CONFIGS: Record<BassSoundName, BassConfig> = {
  analog: {
    oscillator: 'sawtooth',
    envelope: { attack: 0.01, decay: 0.3, sustain: 0.2, release: 0.2 },
    filterQ: 1,
    filterEnvelope: { attack: 0.01, decay: 0.25, sustain: 0.1, release: 0.2, baseFrequency: 120, octaves: 3 },
  },
  round: {
    oscillator: 'sine',
    envelope: { attack: 0.02, decay: 0.4, sustain: 0.35, release: 0.3 },
    filterQ: 0.7,
    filterEnvelope: { attack: 0.02, decay: 0.4, sustain: 0.3, release: 0.3, baseFrequency: 90, octaves: 2 },
  },
  punch: {
    oscillator: 'square',
    envelope: { attack: 0.001, decay: 0.18, sustain: 0.05, release: 0.12 },
    filterQ: 2,
    filterEnvelope: { attack: 0.001, decay: 0.15, sustain: 0.05, release: 0.12, baseFrequency: 200, octaves: 4 },
  },
  upright: {
    oscillator: 'triangle',
    envelope: { attack: 0.012, decay: 0.5, sustain: 0.1, release: 0.25 },
    filterQ: 0.8,
    filterEnvelope: { attack: 0.012, decay: 0.35, sustain: 0.1, release: 0.25, baseFrequency: 140, octaves: 2.5 },
  },
};

export const PIANO_CONFIGS: Record<PianoSoundName, PianoConfig> = {
  electric: {
    harmonicity: 2, modulationIndex: 1.6, oscillator: 'sine',
    envelope: { attack: 0.005, decay: 1.2, sustain: 0.05, release: 0.8 },
    modulationEnvelope: { attack: 0.005, decay: 0.4, sustain: 0, release: 0.2 },
  },
  soft: {
    harmonicity: 1, modulationIndex: 0.4, oscillator: 'sine',
    envelope: { attack: 0.02, decay: 0.9, sustain: 0.15, release: 1.2 },
    modulationEnvelope: { attack: 0.02, decay: 0.6, sustain: 0, release: 0.3 },
  },
  bright: {
    harmonicity: 3, modulationIndex: 4, oscillator: 'triangle',
    envelope: { attack: 0.002, decay: 0.6, sustain: 0.02, release: 0.4 },
    modulationEnvelope: { attack: 0.002, decay: 0.2, sustain: 0, release: 0.15 },
  },
  harpsichord: {
    harmonicity: 5, modulationIndex: 6, oscillator: 'triangle',
    envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.15 },
    modulationEnvelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 },
  },
};

export function isSoundOption<T extends string>(options: SoundOption<T>[], value: unknown): value is T {
  return options.some(option => option.id === value);
}
