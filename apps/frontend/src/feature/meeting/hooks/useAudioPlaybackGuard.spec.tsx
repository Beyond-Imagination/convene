import { MEDIASOUP_WS_EVENTS } from '@convene/shared-interfaces';
import { act, render, renderHook } from '@testing-library/react';
import { useRef } from 'react';

import {
  type AudioPlaybackEvent,
  useAudioPlaybackGuard,
  useAudioPlaybackReport,
} from './useAudioPlaybackGuard';

const TICK_MS = 1000;

function Probe({
  stream,
  onEvent,
}: {
  stream: MediaStream;
  onEvent: (event: AudioPlaybackEvent) => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  useAudioPlaybackGuard({ ref, stream, onEvent });
  return <audio ref={ref} />;
}

describe('useAudioPlaybackGuard', () => {
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const setup = () => {
    const events: AudioPlaybackEvent[] = [];
    const state = { paused: false, time: 0, advancing: true, rejectWith: null as string | null };
    const stream = new MediaStream([{ kind: 'audio' } as MediaStreamTrack]);
    const onEvent = (event: AudioPlaybackEvent) => events.push(event);
    const view = render(
      <Probe
        stream={stream}
        onEvent={onEvent}
      />,
    );
    const el = view.container.querySelector('audio')!;
    el.srcObject = stream;
    vi.spyOn(el, 'paused', 'get').mockImplementation(() => state.paused);
    vi.spyOn(el, 'currentTime', 'get').mockImplementation(() => {
      if (state.advancing && !state.paused) state.time += 1;
      return state.time;
    });
    const play = vi.spyOn(el, 'play').mockImplementation(() => {
      if (state.rejectWith !== null) {
        return Promise.reject(new DOMException('x', state.rejectWith));
      }
      state.paused = false;
      return Promise.resolve();
    });
    const tick = (count = 1) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(TICK_MS * count);
      });
    return { el, events, play, state, stream, tick, view };
  };

  it('정상 재생 중이면 건드리지 않는다', async () => {
    const { events, play, tick } = setup();
    await tick(10);
    expect(play).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('회의 중 재생이 멈추면 다시 재생하고 감지·복구를 알린다', async () => {
    const { events, state, tick } = setup();
    await tick();
    state.paused = true;
    await tick(3);
    expect(state.paused).toBe(false);
    expect(events).toEqual([
      { issue: 'paused', outcome: 'detected' },
      { issue: 'paused', outcome: 'recovered' },
    ]);
  });

  it.each(['click', 'touchend', 'keydown'])(
    '브라우저가 재생을 거부했으면 사용자가 화면을 건드린 순간(%s) 다시 재생한다',
    async (type) => {
      const { events, state, tick } = setup();
      state.paused = true;
      state.rejectWith = 'NotAllowedError';
      await tick(3);
      expect(events).toEqual([
        { issue: 'rejected', outcome: 'detected', errorName: 'NotAllowedError' },
      ]);
      state.rejectWith = null;
      document.dispatchEvent(new Event(type));
      expect(state.paused).toBe(false);
      await tick(2);
      expect(events[1]).toEqual({
        issue: 'rejected',
        outcome: 'recovered',
        errorName: 'NotAllowedError',
      });
    },
  );

  it('재생 중이라는데 위치가 안 움직이면 새 stream으로 다시 연결한다', async () => {
    const { el, events, play, state, stream, tick } = setup();
    state.advancing = false;
    await tick(4);
    expect(el.srcObject).not.toBe(stream);
    expect((el.srcObject as MediaStream).getTracks()).toEqual(stream.getTracks());
    expect(play).toHaveBeenCalled();
    state.advancing = true;
    await tick(2);
    expect(events).toEqual([
      { issue: 'stalled', outcome: 'detected' },
      { issue: 'stalled', outcome: 'recovered' },
    ]);
  });

  it('다시 연결해도 계속 멈춰 있으면 재연결을 무한히 반복하지 않는다', async () => {
    const { play, state, tick } = setup();
    state.advancing = false;
    await tick(60);
    expect(play).toHaveBeenCalledTimes(3);
  });

  it('앱이 백그라운드면 기다렸다가 돌아오는 즉시 재생한다', async () => {
    const { play, state, tick } = setup();
    visibility = 'hidden';
    state.paused = true;
    await tick(5);
    expect(play).not.toHaveBeenCalled();
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('unmount 후에는 재생을 시도하지 않는다', async () => {
    const { play, state, tick, view } = setup();
    view.unmount();
    state.paused = true;
    await tick(3);
    document.dispatchEvent(new Event('click'));
    expect(play).not.toHaveBeenCalled();
  });
});

describe('useAudioPlaybackReport', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const event: AudioPlaybackEvent = { issue: 'paused', outcome: 'detected' };

  it('기기 종류와 마이크 토글 후 지난 시간만 더해 보낸다', () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7)' });
    const emit = vi.fn();
    const { result, rerender } = renderHook(
      ({ muted }) => useAudioPlaybackReport({ emit } as never, 'abc12xyz', muted),
      { initialProps: { muted: true } },
    );
    result.current('p1', event);
    rerender({ muted: false });
    vi.advanceTimersByTime(1500);
    result.current('p1', event);
    const base = { code: 'abc12xyz', producerId: 'p1', ...event, platform: 'ios' };
    expect(emit.mock.calls).toEqual([
      [MEDIASOUP_WS_EVENTS.REPORT_AUDIO_PLAYBACK, base],
      [MEDIASOUP_WS_EVENTS.REPORT_AUDIO_PLAYBACK, { ...base, msSinceMicToggle: 1500 }],
    ]);
  });

  it('같은 producer에 대한 보고는 상한을 넘기지 않는다', () => {
    const emit = vi.fn();
    const { result } = renderHook(() =>
      useAudioPlaybackReport({ emit } as never, 'abc12xyz', true),
    );
    for (let i = 0; i < 50; i += 1) result.current('p1', event);
    expect(emit).toHaveBeenCalledTimes(10);
    result.current('p2', event);
    expect(emit).toHaveBeenCalledTimes(11);
  });
});
