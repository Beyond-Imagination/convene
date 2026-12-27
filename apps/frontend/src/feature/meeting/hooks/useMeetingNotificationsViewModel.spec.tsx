import { MEETING_WS_EVENTS } from '@convene/shared-interfaces';
import { act, renderHook } from '@testing-library/react';

import { useMeetingNotificationsViewModel } from './useMeetingNotificationsViewModel';

const setup = () => {
  const socket = { on: vi.fn(), off: vi.fn() };
  const hook = renderHook(() =>
    useMeetingNotificationsViewModel({
      socket,
      selfParticipantId: 'me',
      onOpenChat: vi.fn(),
    }),
  );
  const joined = (participantId: string, nickname: string) => {
    const listener = socket.on.mock.calls.find(
      ([event]) => event === MEETING_WS_EVENTS.PARTICIPANT_JOINED,
    )?.[1];
    act(() => listener?.({ participantId, nickname, joinedAt: '2026-12-13T09:00:00Z' }));
  };
  return { ...hook, socket, joined };
};

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('알림 상태가 바뀔 때만 ViewModel 값을 갱신한다', () => {
  const { result, rerender, joined } = setup();
  const initial = result.current;
  rerender();
  expect(result.current).toBe(initial);

  joined('p1', '지은');
  const withNotice = result.current;
  expect(withNotice).not.toBe(initial);
  expect(withNotice.notice).toEqual({ kind: 'join', nickname: '지은' });
  rerender();
  expect(result.current).toBe(withNotice);
});

it('입장 팝업은 마지막 이백 밀리초 동안 페이드아웃하고 세 초 뒤 닫힌다', () => {
  const { result, joined } = setup();
  joined('p1', '지은');
  expect(result.current.notice).toEqual({ kind: 'join', nickname: '지은' });
  act(() => vi.advanceTimersByTime(2799));
  expect(result.current.isClosing).toBe(false);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.isClosing).toBe(true);
  expect(result.current.notice).not.toBeNull();
  act(() => vi.advanceTimersByTime(200));
  expect(result.current.notice).toBeNull();
});

it('자동 페이드아웃 중 포커스가 들어오면 알림을 유지하고 닫기 동작은 실행한다', () => {
  const { result, joined } = setup();
  joined('p1', '지은');
  act(() => vi.advanceTimersByTime(2800));
  expect(result.current.isClosing).toBe(true);

  act(() => result.current.setInteraction('focus', true));
  act(() => vi.advanceTimersByTime(3000));
  expect(result.current.isClosing).toBe(false);
  expect(result.current.notice?.kind).toBe('join');

  act(() => result.current.dismiss());
  act(() => vi.advanceTimersByTime(200));
  expect(result.current.notice).toBeNull();
});

it('본인 입장과 같은 참가자의 중복 입장은 알리지 않는다', () => {
  const { result, joined } = setup();
  joined('me', '나');
  expect(result.current.notice).toBeNull();
  joined('p1', '지은');
  act(() => result.current.dismiss());
  act(() => vi.advanceTimersByTime(200));
  joined('p1', '지은');
  expect(result.current.notice).toBeNull();
});

it('채팅 본문은 이모지를 나누지 않고 스무 자까지만 보여 주며 최신 팝업으로 교체한다', () => {
  const { result } = setup();
  act(() => result.current.notifyChat({ nickname: '민수', text: '가'.repeat(21), sentAt: '1' }));
  expect(result.current.notice).toEqual({ kind: 'chat', text: `민수: ${'가'.repeat(20)}...` });
  act(() => vi.advanceTimersByTime(2900));
  expect(result.current.isClosing).toBe(true);
  act(() => result.current.notifyChat({ nickname: '서연', text: '👩‍💻'.repeat(21), sentAt: '2' }));
  expect(result.current.notice).toEqual({ kind: 'chat', text: `서연: ${'👩‍💻'.repeat(20)}...` });
  expect(result.current.isClosing).toBe(false);
  act(() => vi.advanceTimersByTime(100));
  expect(result.current.notice).not.toBeNull();
  act(() => vi.advanceTimersByTime(2700));
  expect(result.current.isClosing).toBe(true);
  act(() => vi.advanceTimersByTime(200));
  expect(result.current.notice).toBeNull();
});

it('팝업을 닫아도 미읽음 개수는 유지하고 채팅을 열 때만 해제한다', () => {
  const { result } = setup();
  act(() => result.current.setUnreadCount(3));
  act(() => result.current.notifyChat({ nickname: '민수', text: '안녕', sentAt: '1' }));
  act(() => result.current.dismiss());
  expect(result.current.unreadCount).toBe(3);
  act(() => result.current.openChat());
  expect(result.current.unreadCount).toBe(0);
  expect(result.current.readRequest).toBe(1);
});

it('다른 앱을 볼 때는 화면 팝업이나 시스템 알림 없이 미읽음만 유지한다', () => {
  const createNotification = vi.fn();
  const requestPermission = vi.fn();
  const register = vi.fn();
  class FakeNotification {
    static permission = 'granted';
    static requestPermission = requestPermission;
    constructor() {
      createNotification();
    }
  }
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  vi.mocked(document.hasFocus).mockReturnValue(false);
  const { result, joined } = setup();
  joined('p1', '지은');
  act(() => {
    result.current.setUnreadCount(1);
    result.current.notifyChat({ nickname: '민수', text: '확인 부탁드려요', sentAt: '1' });
  });
  expect(result.current.notice).toBeNull();
  expect(result.current.unreadCount).toBe(1);
  expect(createNotification).not.toHaveBeenCalled();
  expect(requestPermission).not.toHaveBeenCalled();
  expect(register).not.toHaveBeenCalled();
});

it('닫기 버튼으로 닫을 때도 페이드아웃하며 다시 닫아도 종료 시간이 늦춰지지 않는다', () => {
  const { result, joined } = setup();
  joined('p1', '지은');
  act(() => result.current.dismiss());
  expect(result.current.isClosing).toBe(true);
  expect(result.current.notice).not.toBeNull();
  act(() => vi.advanceTimersByTime(100));
  act(() => result.current.dismiss());
  act(() => vi.advanceTimersByTime(100));
  expect(result.current.notice).toBeNull();
});
