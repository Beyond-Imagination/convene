'use client';

import {
  type AudioPlaybackErrorName,
  type AudioPlaybackIssue,
  type AudioPlaybackOutcome,
  type ClientPlatform,
  MEDIASOUP_WS_EVENTS,
  type ReportAudioPlaybackRequest,
} from '@convene/shared-interfaces';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';

const CHECK_INTERVAL_MS = 1000;
/** 재생 위치가 이만큼 연속으로 그대로면 멈춘 것으로 본다. */
const STALLED_CHECKS = 3;
const MAX_REATTACH = 3;
const MAX_REPORTS_PER_PRODUCER = 10;
/** 브라우저가 "사용자가 조작했다"고 인정해 소리 재생을 허용하는 이벤트. */
const GESTURE_EVENTS = ['click', 'touchend', 'keydown'] as const;

interface DetectedIssue {
  readonly issue: AudioPlaybackIssue;
  readonly errorName?: AudioPlaybackErrorName;
}

export interface AudioPlaybackEvent extends DetectedIssue {
  readonly outcome: AudioPlaybackOutcome;
}

export type ReportAudioPlayback = (producerId: string, event: AudioPlaybackEvent) => void;

export interface UseAudioPlaybackGuardParams {
  readonly ref: RefObject<HTMLAudioElement | null>;
  readonly stream: MediaStream;
  readonly onEvent: (event: AudioPlaybackEvent) => void;
}

const errorNameOf = (e: unknown): AudioPlaybackErrorName => {
  const name = e instanceof Error || e instanceof DOMException ? e.name : '';
  return name === 'NotAllowedError' || name === 'AbortError' ? name : 'other';
};

const platformOf = ({ userAgent, maxTouchPoints }: Navigator): ClientPlatform => {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  // iPadOS는 자신을 Macintosh로 소개한다.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return 'ios';
  return /Android/.test(userAgent) ? 'android' : 'desktop';
};

/**
 * 원격 음성 하나가 소리 없이 방치되지 않게 지킨다. 재생이 거부되거나 멈추면 다시 재생하고,
 * 재생 중이라는데 위치가 안 움직이면 새 stream으로 다시 연결한다.
 */
export function useAudioPlaybackGuard({ ref, stream, onEvent }: UseAudioPlaybackGuardParams): void {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    let disposed = false;
    let current: DetectedIssue | null = null;
    let lastTime = el.currentTime;
    let stalledChecks = 0;
    let reattached = 0;

    const detect = (next: DetectedIssue): void => {
      if (disposed || current !== null) return;
      current = next;
      onEventRef.current({ ...next, outcome: 'detected' });
    };

    const replay = (): void => {
      el.play().then(
        () => detect({ issue: 'paused' }),
        (e: unknown) => detect({ issue: 'rejected', errorName: errorNameOf(e) }),
      );
    };

    const reattach = (): void => {
      reattached += 1;
      stalledChecks = 0;
      detect({ issue: 'stalled' });
      el.srcObject = new MediaStream(stream.getTracks());
      lastTime = el.currentTime;
      el.play().catch(() => {});
    };

    const check = (): void => {
      if (document.visibilityState !== 'visible') return;
      if (el.paused) {
        replay();
        return;
      }
      const time = el.currentTime;
      if (time > lastTime) {
        if (current !== null) onEventRef.current({ ...current, outcome: 'recovered' });
        current = null;
        stalledChecks = 0;
        reattached = 0;
      } else {
        stalledChecks += 1;
        if (stalledChecks >= STALLED_CHECKS && reattached < MAX_REATTACH) reattach();
      }
      lastTime = time;
    };

    const replayIfPaused = (): void => {
      if (document.visibilityState === 'visible' && el.paused) replay();
    };

    const timer = setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', replayIfPaused);
    for (const type of GESTURE_EVENTS) document.addEventListener(type, replayIfPaused, true);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', replayIfPaused);
      for (const type of GESTURE_EVENTS) document.removeEventListener(type, replayIfPaused, true);
    };
  }, [ref, stream]);
}

/** 재생 문제를 서버 로그로 보낸다. 폰에서는 콘솔을 볼 수 없다. */
export function useAudioPlaybackReport(
  socket: Socket | null,
  code: string,
  isAudioMuted: boolean,
): ReportAudioPlayback {
  const micToggledAtRef = useRef<number | null>(null);
  const prevMutedRef = useRef(isAudioMuted);
  const reportCountsRef = useRef(new Map<string, number>());

  useEffect(() => {
    if (prevMutedRef.current === isAudioMuted) return;
    prevMutedRef.current = isAudioMuted;
    micToggledAtRef.current = Date.now();
  }, [isAudioMuted]);

  return useCallback(
    (producerId, event) => {
      const count = reportCountsRef.current.get(producerId) ?? 0;
      if (socket === null || count >= MAX_REPORTS_PER_PRODUCER) return;
      reportCountsRef.current.set(producerId, count + 1);
      const request: ReportAudioPlaybackRequest = {
        code,
        producerId,
        ...event,
        platform: platformOf(navigator),
        ...(micToggledAtRef.current === null
          ? {}
          : { msSinceMicToggle: Date.now() - micToggledAtRef.current }),
      };
      socket.emit(MEDIASOUP_WS_EVENTS.REPORT_AUDIO_PLAYBACK, request);
    },
    [socket, code],
  );
}
