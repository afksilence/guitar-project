import { useCallback, useEffect, useRef, useState } from 'react';
import { loadToneRuntime } from '../audio/toneRuntime';
import type { useAudio } from '../audio/useAudio';
import { midiToFreq } from '../core/music';
import { PPQ, TICKS_PER_STEP, ticksPerBar } from '../core/time';
import type { AutomationLane, TimelineEvent, TrackKind } from '../core/model';
import { sampleAutomation } from '../core/automation';
import {
  eventToVoice, playheadStep, sortEvents, type EnabledTracks,
} from './playback';
type AudioApi = ReturnType<typeof useAudio>;
type ToneModule = typeof import('tone');

/** Четыре четверти отсчёта перед первым звуком. */
const COUNT_IN_TICKS = 4 * PPQ;

/**
 * Событийный транспорт.
 *
 * Все `TimelineEvent` планируются на шкале Tone.Transport по тикам:
 * темп, свинг и цикл обрабатываются транспортом, а не индексами шагов.
 * Отдельный клок 1/16 двигает подсветку, метроном и определяет конец
 * нецикличного воспроизведения.
 */
export function usePlayer(
  events: TimelineEvent[],
  lengthTicks: number,
  trackKinds: Record<string, TrackKind>,
  enabled: EnabledTracks,
  trackAudible: Record<string, boolean>,
  audio: AudioApi,
  initialBpm = 90,
  initialLoop = true,
  initialSwing = 0,
  initialCountIn = false,
  barTicks = ticksPerBar(),
  automation: AutomationLane[] = [],
) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentGlobalIdx, setCurrentGlobalIdx] = useState(0);
  const [currentTick, setCurrentTick] = useState(0);
  const [bpm, setBpmState] = useState(initialBpm);
  const [loop, setLoopState] = useState(initialLoop);
  const [swing, setSwingState] = useState(initialSwing);
  const [countIn, setCountInState] = useState(initialCountIn);

  const eventsRef = useRef(events);
  const lengthRef = useRef(lengthTicks);
  const trackKindsRef = useRef(trackKinds);
  const enabledRef = useRef(enabled);
  const trackAudibleRef = useRef(trackAudible);
  const audioRef = useRef(audio);
  const bpmRef = useRef(bpm);
  const loopRef = useRef(loop);
  const swingRef = useRef(swing);
  const countInRef = useRef(countIn);
  const barTicksRef = useRef(barTicks);
  const automationRef = useRef(automation);

  const isPlayingRef = useRef(false);
  const offsetRef = useRef(0);
  const lastStepRef = useRef(-1);
  const tapTimesRef = useRef<number[]>([]);
  const toneRef = useRef<ToneModule | null>(null);
  const tonePromiseRef = useRef<Promise<ToneModule> | null>(null);

  const eventIdsRef = useRef<number[]>([]);
  const countInIdsRef = useRef<number[]>([]);
  const clockIdRef = useRef<number | null>(null);
  const endIdRef = useRef<number | null>(null);

  useEffect(() => { eventsRef.current = events; }, [events]);
  useEffect(() => { lengthRef.current = lengthTicks; }, [lengthTicks]);
  useEffect(() => { trackKindsRef.current = trackKinds; }, [trackKinds]);
  useEffect(() => { enabledRef.current = enabled; }, [enabled]);
  useEffect(() => { trackAudibleRef.current = trackAudible; }, [trackAudible]);
  useEffect(() => { audioRef.current = audio; }, [audio]);
  useEffect(() => { bpmRef.current = bpm; }, [bpm]);
  useEffect(() => { loopRef.current = loop; }, [loop]);
  useEffect(() => { swingRef.current = swing; }, [swing]);
  useEffect(() => { countInRef.current = countIn; }, [countIn]);
  useEffect(() => { barTicksRef.current = barTicks; }, [barTicks]);
  useEffect(() => { automationRef.current = automation; }, [automation]);

  const ensureTone = useCallback(() => {
    if (!tonePromiseRef.current) {
      tonePromiseRef.current = loadToneRuntime().then(mod => {
        toneRef.current = mod;
        return mod;
      });
    }
    return tonePromiseRef.current;
  }, []);

  const trigger = useCallback((event: TimelineEvent, time: number) => {
    const kind = trackKindsRef.current[event.trackId];
    if (!kind || !enabledRef.current[kind]) return;
    if (trackAudibleRef.current[event.trackId] === false) return;

    const voice = eventToVoice(event, kind);
    if (!voice) return;

    const api = audioRef.current;
    if (voice.type === 'strum') {
      api.playStrum(voice.frets, voice.direction, voice.velocity, time);
    } else if (voice.type === 'mute') {
      api.playMute(voice.velocity, time);
    } else if (voice.type === 'note') {
      const freq = midiToFreq(voice.midi);
      const duration = `${Math.max(1, Math.round(event.durationTicks))}i`;
      if (voice.instrument === 'bass') api.playBass(freq, voice.velocity, time, duration);
      else api.playPiano(freq, voice.velocity, time, duration);
    } else {
      if (voice.hit === 'kick') api.playKick(voice.velocity, time);
      else if (voice.hit === 'snare') api.playSnare(voice.velocity, time);
      else if (voice.hit === 'hihat') api.playHihat(voice.velocity, time);
      else if (voice.hit === 'tom') api.playTom(voice.velocity, time);
      else if (voice.hit === 'clap') api.playClap(voice.velocity, time);
      else api.playCrash(voice.velocity, time);
    }
  }, []);
  const triggerRef = useRef(trigger);
  useEffect(() => { triggerRef.current = trigger; }, [trigger]);

  const clearScheduled = useCallback(() => {
    const transport = toneRef.current?.getTransport();
    if (!transport) return;
    eventIdsRef.current.forEach(id => transport.clear(id));
    countInIdsRef.current.forEach(id => transport.clear(id));
    if (clockIdRef.current !== null) transport.clear(clockIdRef.current);
    if (endIdRef.current !== null) transport.clear(endIdRef.current);
    eventIdsRef.current = [];
    countInIdsRef.current = [];
    clockIdRef.current = null;
    endIdRef.current = null;
  }, []);

  const stop = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    setCurrentTick(0);
    clearScheduled();
    toneRef.current?.getTransport().stop();
    // Возвращаем каналы к ручным настройкам микшера после автоматизации.
    audioRef.current.restoreMixer();
  }, [clearScheduled]);
  const stopRef = useRef(stop);
  useEffect(() => { stopRef.current = stop; }, [stop]);

  const onClock = useCallback((time: number) => {
    if (!isPlayingRef.current) return;
    const Tone = toneRef.current;
    if (!Tone) return;

    const transport = Tone.getTransport();
    const rawTick = transport.getTicksAtTime(time);
    // На самом первом тике транспорт иногда ещё не привязан ко времени — не даём NaN уйти в UI.
    const tick = Number.isFinite(rawTick) ? Math.round(rawTick) : 0;
    const offset = offsetRef.current;
    const length = Math.max(1, Math.round(lengthRef.current));
    const endTick = offset + length;

    if (!loopRef.current && tick >= endTick - 1) {
      stopRef.current();
      return;
    }

    const api = audioRef.current;
    if (tick >= offset && api.metronomeEnabled) {
      const pass = (tick - offset) % length;
      if (pass % PPQ === 0) {
        api.playClick(pass % barTicksRef.current === 0, time);
      }
    }

    const passTick = tick <= offset ? 0 : (tick - offset) % length;

    // Огибающие снимаем на каждом шаге клока: между шагами параметры
    // плавно доезжают до следующего значения.
    if (tick >= offset) {
      for (const lane of automationRef.current) {
        if (lane.points.length === 0) continue;
        const value = sampleAutomation(lane.target, lane.points, passTick);
        if (value === null) continue;
        api.applyAutomation(lane.kind, lane.target, value, time);
      }
    }

    Tone.getDraw().schedule(() => {
      if (isPlayingRef.current) setCurrentTick(passTick);
    }, time);

    const step = playheadStep(tick, offset, length, TICKS_PER_STEP);
    if (step !== lastStepRef.current) {
      lastStepRef.current = step;
      Tone.getDraw().schedule(() => {
        if (isPlayingRef.current) setCurrentGlobalIdx(step);
      }, time);
    }
  }, []);
  const clockRef = useRef(onClock);
  useEffect(() => { clockRef.current = onClock; }, [onClock]);

  /** Пересобирает план транспорта, не останавливая его. */
  const rebuildSchedule = useCallback((Tone: ToneModule) => {
    const transport = Tone.getTransport();
    clearScheduled();

    transport.PPQ = PPQ;
    transport.bpm.value = bpmRef.current;
    transport.swing = swingRef.current / 100;
    transport.swingSubdivision = '8n';

    const offset = countInRef.current ? COUNT_IN_TICKS : 0;
    const length = Math.max(1, Math.round(lengthRef.current));
    const endTick = offset + length;
    offsetRef.current = offset;

    transport.loopStart = `${offset}i`;
    transport.loopEnd = `${endTick}i`;
    transport.loop = loopRef.current;

    // Если транспорт уже играет, а паттерн стал короче — возвращаемся в цикл.
    if (transport.state === 'started' && transport.getTicksAtTime(Tone.now()) > endTick) {
      transport.ticks = offset;
    }

    if (offset > 0) {
      for (let beat = 0; beat < 4; beat++) {
        countInIdsRef.current.push(
          transport.scheduleOnce(
            time => audioRef.current.playClick(beat === 0, time),
            `${beat * PPQ}i`
          )
        );
      }
    }

    for (const event of sortEvents(eventsRef.current)) {
      if (event.startTick < 0 || event.startTick >= length) continue;
      const at = offset + event.startTick;
      eventIdsRef.current.push(
        transport.schedule(time => triggerRef.current(event, time), `${at}i`)
      );
    }

    clockIdRef.current = transport.scheduleRepeat(
      time => clockRef.current(time),
      '16n',
      `${offset}i`
    );

    if (!loopRef.current) {
      endIdRef.current = transport.scheduleOnce(
        () => stopRef.current(),
        `${endTick}i`
      );
    }
  }, [clearScheduled]);
  const rebuildRef = useRef(rebuildSchedule);
  useEffect(() => { rebuildRef.current = rebuildSchedule; }, [rebuildSchedule]);

  // Правки проекта пересобирают план на лету, позиция и звук не прерываются.
  useEffect(() => {
    if (isPlayingRef.current && toneRef.current) {
      rebuildSchedule(toneRef.current);
    }
  }, [events, lengthTicks, rebuildSchedule]);

  const start = useCallback(async () => {
    const Tone = await ensureTone();
    await Tone.start();
    if (isPlayingRef.current) return;

    const transport = Tone.getTransport();
    transport.stop();
    rebuildSchedule(Tone);

    lastStepRef.current = -1;
    isPlayingRef.current = true;
    setIsPlaying(true);
    setCurrentGlobalIdx(0);
    setCurrentTick(0);
    transport.start(Tone.now() + 0.05);
  }, [ensureTone, rebuildSchedule]);

  const toggle = useCallback(() => {
    if (isPlayingRef.current) stop();
    else void start();
  }, [start, stop]);

  const setBpm = useCallback((v: number) => {
    bpmRef.current = v;
    setBpmState(v);
    if (toneRef.current) toneRef.current.getTransport().bpm.value = v;
  }, []);

  const tapTempo = useCallback(() => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter(t => now - t < 2000);
    recent.push(now);
    tapTimesRef.current = recent.slice(-4);
    if (recent.length < 2) return;
    const intervals = recent.slice(1).map((t, i) => t - recent[i]);
    const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const next = Math.max(50, Math.min(180, Math.round(60000 / avg)));
    setBpm(next);
  }, [setBpm]);

  const setLoop = useCallback((v: boolean) => {
    loopRef.current = v;
    setLoopState(v);

    const Tone = toneRef.current;
    if (!Tone || !isPlayingRef.current) return;
    const transport = Tone.getTransport();
    transport.loop = v;

    if (v) {
      if (endIdRef.current !== null) {
        transport.clear(endIdRef.current);
        endIdRef.current = null;
      }
      return;
    }

    const endTick = offsetRef.current + Math.max(1, Math.round(lengthRef.current));
    if (transport.getTicksAtTime(Tone.now()) >= endTick) {
      stop();
      return;
    }
    if (endIdRef.current === null) {
      endIdRef.current = transport.scheduleOnce(() => stopRef.current(), `${endTick}i`);
    }
  }, [stop]);

  const setSwing = useCallback((v: number) => {
    swingRef.current = v;
    setSwingState(v);
    if (toneRef.current) toneRef.current.getTransport().swing = v / 100;
  }, []);

  const setCountIn = useCallback((v: boolean) => {
    countInRef.current = v;
    setCountInState(v);
  }, []);

  useEffect(() => () => {
    const transport = toneRef.current?.getTransport();
    if (!transport) return;
    eventIdsRef.current.forEach(id => transport.clear(id));
    countInIdsRef.current.forEach(id => transport.clear(id));
    if (clockIdRef.current !== null) transport.clear(clockIdRef.current);
    if (endIdRef.current !== null) transport.clear(endIdRef.current);
    transport.stop();
  }, []);

  return {
    isPlaying,
    currentGlobalIdx,
    currentTick,
    bpm, setBpm, tapTempo,
    loop, setLoop,
    swing, setSwing,
    countIn, setCountIn,
    toggle,
    stop,
  };
}
