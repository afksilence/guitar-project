import { useCallback, useEffect, useRef, useState } from 'react';
import {
  playStrum as engineStrum,
  playMute as engineMute,
  setTone as engineSetTone,
  setInstrumentVolume as engineSetVolume,
  setInstrumentPan as engineSetPan,
  setInstrumentSend as engineSetSend,
  setInstrumentEq as engineSetEq,
  setInstrumentEffect as engineSetEffect,
  applyAutomationValue as engineApplyAutomation,
  restoreMixerSettings as engineRestoreMixer,
  setMasterVolume as engineSetMasterVolume,
  getChannelLevels as engineGetLevels,
  getMasterLevel as engineGetMasterLevel,
  setAudioEnabled as engineSetEnabled,
  setCapo as engineSetCapo,
  setDrumKit as engineSetDrumKit,
  setBassSound as engineSetBassSound,
  setPianoSound as engineSetPianoSound,
  setSampleSet as engineSetSampleSet,
  playKick as engineKick,
  playSnare as engineSnare,
  playHihat as engineHihat,
  playBass as engineBass,
  playPiano as enginePiano,
  playTom as engineTom,
  playClap as engineClap,
  playCrash as engineCrash,
  playClick as engineClick,
  type BassSoundName,
  type DrumKitName,
  type InstrumentName,
  type PianoSoundName,
  type SampleSetName,
} from './engine';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings, type ChannelEffects, type ChannelEq, type ChannelSends } from './types';
import type { AutomationTarget } from '../core/model';

export function useAudio(initial: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
  const [tone, setToneState] = useState(initial.tone);
  const [enabled, setEnabledState] = useState(initial.enabled);
  const [hardness, setHardnessState] = useState(initial.hardness);
  const [volumes, setVolumesState] = useState(initial.volumes);
  const [pans, setPansState] = useState(initial.pans);
  const [sends, setSendsState] = useState(initial.sends);
  const [eq, setEqState] = useState(initial.eq);
  const [effects, setEffectsState] = useState(initial.effects);
  const [masterVolume, setMasterVolumeState] = useState(initial.masterVolume);
  const [capo, setCapoState] = useState(initial.capo);
  const [drumKit, setDrumKitState] = useState<DrumKitName>(initial.drumKit);
  const [bassSound, setBassSoundState] = useState<BassSoundName>(initial.bassSound);
  const [pianoSound, setPianoSoundState] = useState<PianoSoundName>(initial.pianoSound);
  const [sampleSet, setSampleSetState] = useState<SampleSetName>(initial.sampleSet);
  const [metronomeEnabled, setMetronomeEnabledState] = useState(initial.metronomeEnabled);

  const enabledRef = useRef(enabled);
  const hardnessRef = useRef(hardness);

  useEffect(() => {
    engineSetTone(initial.tone);
    engineSetEnabled(initial.enabled);
    engineSetCapo(initial.capo);
    engineSetDrumKit(initial.drumKit);
    engineSetBassSound(initial.bassSound);
    engineSetPianoSound(initial.pianoSound);
    engineSetSampleSet(initial.sampleSet);
    (Object.keys(initial.volumes) as InstrumentName[]).forEach(inst =>
      engineSetVolume(inst, initial.volumes[inst])
    );
    (Object.keys(initial.pans) as InstrumentName[]).forEach(inst =>
      engineSetPan(inst, initial.pans[inst])
    );
    (Object.keys(initial.sends) as InstrumentName[]).forEach(inst => {
      engineSetSend(inst, 'reverb', initial.sends[inst].reverb);
      engineSetSend(inst, 'delay', initial.sends[inst].delay);
    });
    (Object.keys(initial.eq) as InstrumentName[]).forEach(inst => {
      engineSetEq(inst, 'low', initial.eq[inst].low);
      engineSetEq(inst, 'mid', initial.eq[inst].mid);
      engineSetEq(inst, 'high', initial.eq[inst].high);
    });
    (Object.keys(initial.effects) as InstrumentName[]).forEach(inst => {
      engineSetEffect(inst, 'drive', initial.effects[inst].drive);
      engineSetEffect(inst, 'chorus', initial.effects[inst].chorus);
      engineSetEffect(inst, 'filter', initial.effects[inst].filter);
    });
    engineSetMasterVolume(initial.masterVolume);
    // Применяем начальные настройки один раз при монтировании.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hardnessFactor = () => 0.3 + 0.7 * (hardnessRef.current / 100);

  const setTone = useCallback((t: number) => {
    setToneState(t);
    engineSetTone(t);
  }, []);

  const setEnabled = useCallback((e: boolean) => {
    enabledRef.current = e;
    setEnabledState(e);
    engineSetEnabled(e);
  }, []);

  const setHardness = useCallback((h: number) => {
    hardnessRef.current = h;
    setHardnessState(h);
  }, []);

  const setVolume = useCallback((inst: InstrumentName, val: number) => {
    setVolumesState(prev => ({ ...prev, [inst]: val }));
    engineSetVolume(inst, val);
  }, []);

  const setPan = useCallback((inst: InstrumentName, val: number) => {
    const safe = Math.min(1, Math.max(-1, val));
    setPansState(prev => ({ ...prev, [inst]: safe }));
    engineSetPan(inst, safe);
  }, []);

  const setSend = useCallback((
    inst: InstrumentName,
    send: keyof ChannelSends,
    val: number
  ) => {
    const safe = Math.round(Math.min(100, Math.max(0, val)));
    setSendsState(prev => ({
      ...prev,
      [inst]: { ...prev[inst], [send]: safe },
    }));
    engineSetSend(inst, send, safe);
  }, []);

  const setEq = useCallback((
    inst: InstrumentName,
    band: keyof ChannelEq,
    val: number
  ) => {
    const safe = Math.round(Math.min(12, Math.max(-12, val)));
    setEqState(prev => ({
      ...prev,
      [inst]: { ...prev[inst], [band]: safe },
    }));
    engineSetEq(inst, band, safe);
  }, []);

  const setEffect = useCallback((
    inst: InstrumentName,
    effect: keyof ChannelEffects,
    val: number
  ) => {
    const safe = Math.round(Math.min(100, Math.max(0, val)));
    setEffectsState(prev => ({
      ...prev,
      [inst]: { ...prev[inst], [effect]: safe },
    }));
    engineSetEffect(inst, effect, safe);
  }, []);

  const setMasterVolume = useCallback((val: number) => {
    const safe = Math.round(Math.min(100, Math.max(0, val)));
    setMasterVolumeState(safe);
    engineSetMasterVolume(safe);
  }, []);

  const applyAutomation = useCallback((
    inst: InstrumentName,
    target: AutomationTarget,
    value: number,
    time?: number
  ) => {
    engineApplyAutomation(inst, target, value, time);
  }, []);

  const restoreMixer = useCallback(() => {
    engineRestoreMixer();
  }, []);

  const getLevels = useCallback(() => engineGetLevels(), []);
  const getMasterLevel = useCallback(() => engineGetMasterLevel(), []);
  const getSettings = useCallback((): AudioSettings => ({
    tone, enabled, hardness, volumes, pans, sends, eq, effects, masterVolume,
    capo, drumKit, bassSound, pianoSound, sampleSet, metronomeEnabled,
  }), [
    tone, enabled, hardness, volumes, pans, sends, eq, effects, masterVolume,
    capo, drumKit, bassSound, pianoSound, sampleSet, metronomeEnabled,
  ]);

  const setCapo = useCallback((value: number) => {
    setCapoState(value);
    engineSetCapo(value);
  }, []);

  const setDrumKit = useCallback((value: DrumKitName) => {
    setDrumKitState(value);
    engineSetDrumKit(value);
  }, []);

  const setBassSound = useCallback((value: BassSoundName) => {
    setBassSoundState(value);
    engineSetBassSound(value);
  }, []);

  const setPianoSound = useCallback((value: PianoSoundName) => {
    setPianoSoundState(value);
    engineSetPianoSound(value);
  }, []);

  const setSampleSet = useCallback((value: SampleSetName) => {
    setSampleSetState(value);
    engineSetSampleSet(value);
  }, []);

  const setMetronomeEnabled = useCallback((value: boolean) => {
    setMetronomeEnabledState(value);
  }, []);

  const playStrum = useCallback((
    frets: (number | null)[],
    direction: 'down' | 'up',
    velocity = 1,
    time?: number
  ) => {
    if (!enabledRef.current || volumes.guitar === 0) return;
    void engineStrum(frets, direction, velocity * hardnessFactor(), time);
  }, [volumes.guitar]);

  const playMute = useCallback((velocity = 0.75, time?: number) => {
    if (!enabledRef.current || volumes.guitar === 0) return;
    void engineMute(velocity * hardnessFactor(), time);
  }, [volumes.guitar]);

  const playKick = useCallback((velocity = 1, time?: number) => {
    if (!enabledRef.current || volumes.drums === 0) return;
    void engineKick(velocity, time);
  }, [volumes.drums]);

  const playSnare = useCallback((velocity = 1, time?: number) => {
    if (!enabledRef.current || volumes.drums === 0) return;
    void engineSnare(velocity, time);
  }, [volumes.drums]);

  const playHihat = useCallback((velocity = 1, time?: number) => {
    if (!enabledRef.current || volumes.drums === 0) return;
    void engineHihat(velocity, time);
  }, [volumes.drums]);

  const playBass = useCallback((freq: number, velocity = 1, time?: number, duration?: string | number) => {
    if (!enabledRef.current || volumes.bass === 0) return;
    void engineBass(freq, velocity, time, duration);
  }, [volumes.bass]);

  const playPiano = useCallback((freq: number, velocity = 1, time?: number, duration?: string | number) => {
    if (!enabledRef.current || volumes.piano === 0) return;
    void enginePiano(freq, velocity, time, duration);
  }, [volumes.piano]);

  const playTom = useCallback((velocity = 1, time?: number) => {
    if (!enabledRef.current || volumes.drums === 0) return;
    void engineTom(velocity, time);
  }, [volumes.drums]);

  const playClap = useCallback((velocity = 1, time?: number) => {
    if (!enabledRef.current || volumes.drums === 0) return;
    void engineClap(velocity, time);
  }, [volumes.drums]);

  const playCrash = useCallback((velocity = 1, time?: number) => {
    if (!enabledRef.current || volumes.drums === 0) return;
    void engineCrash(velocity, time);
  }, [volumes.drums]);

  const playClick = useCallback((accent = false, time?: number) => {
    void engineClick(accent, time);
  }, []);

  return {
    tone, setTone,
    enabled, setEnabled,
    hardness, setHardness,
    volumes, setVolume,
    pans, setPan,
    sends, setSend,
    eq, setEq,
    effects, setEffect,
    masterVolume, setMasterVolume,
    applyAutomation, restoreMixer,
    getLevels, getMasterLevel,
    getSettings,
    capo, setCapo,
    drumKit, setDrumKit,
    bassSound, setBassSound,
    pianoSound, setPianoSound,
    sampleSet, setSampleSet,
    metronomeEnabled, setMetronomeEnabled,
    playStrum, playMute,
    playKick, playSnare,
    playHihat, playBass,
    playPiano, playTom,
    playClap, playCrash,
    playClick,
  };
}
