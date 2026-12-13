import { MEETING_WS_EVENTS } from '@convene/shared-interfaces';
import { act, renderHook } from '@testing-library/react';

import { NOTIFICATION_PREFERENCES_KEY } from '@/shared/stores/notification-preferences.store';

import { useMeetingNotificationsViewModel } from './useMeetingNotificationsViewModel';

const setup = () => {
  const socket = { on: vi.fn(), off: vi.fn() };
  const hook = renderHook(() =>
    useMeetingNotificationsViewModel({
      socket,
      code: 'abc12xyz',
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

it('다른 참가자의 입장을 알리고 네 초 뒤 자동으로 닫는다', () => {
  const { result, joined } = setup();
  joined('p1', '지은');
  expect(result.current.notice).toEqual({ kind: 'join', text: '지은님이 입장했습니다' });
  act(() => vi.advanceTimersByTime(4000));
  expect(result.current.notice).toBeNull();
});

it('본인 입장과 같은 참가자의 중복 입장은 알리지 않는다', () => {
  const { result, joined } = setup();
  joined('me', '나');
  expect(result.current.notice).toBeNull();
  joined('p1', '지은');
  act(() => result.current.dismiss());
  joined('p1', '지은');
  expect(result.current.notice).toBeNull();
});

it('채팅 본문은 이모지를 나누지 않고 스무 자까지만 보여 주며 최신 팝업으로 교체한다', () => {
  const { result } = setup();
  act(() => result.current.notifyChat({ nickname: '민수', text: '가'.repeat(21), sentAt: '1' }));
  expect(result.current.notice?.text).toBe(`민수: ${'가'.repeat(20)}...`);
  act(() => vi.advanceTimersByTime(3000));
  act(() => result.current.notifyChat({ nickname: '서연', text: '👩‍💻'.repeat(21), sentAt: '2' }));
  expect(result.current.notice?.text).toBe(`서연: ${'👩‍💻'.repeat(20)}...`);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.notice).not.toBeNull();
  act(() => vi.advanceTimersByTime(3000));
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

it('다른 앱을 볼 때는 시스템 채팅 알림만 띄우며 클릭하면 회의 채팅을 연다', async () => {
  const create = vi.fn();
  const close = vi.fn();
  class FakeNotification {
    static permission = 'granted';
    onclick: (() => void) | null = null;
    close = close;
    constructor(title: string, options: NotificationOptions) {
      create(title, options, this);
    }
  }
  vi.stubGlobal('Notification', FakeNotification);
  vi.mocked(document.hasFocus).mockReturnValue(false);
  window.localStorage.setItem(
    NOTIFICATION_PREFERENCES_KEY,
    JSON.stringify({ desktopNotifications: true }),
  );
  const { result, joined } = setup();
  joined('p1', '지은');
  expect(result.current.notice).toBeNull();
  expect(create).not.toHaveBeenCalled();
  await act(async () =>
    result.current.notifyChat({ nickname: '민수', text: '확인 부탁드려요', sentAt: '1' }),
  );
  expect(result.current.notice).toBeNull();
  expect(create).toHaveBeenCalledWith(
    'Convene · 회의 abc12xyz',
    expect.objectContaining({ body: '민수: 확인 부탁드려요', silent: true }),
    expect.anything(),
  );
  act(() => create.mock.calls[0][2].onclick());
  expect(result.current.readRequest).toBe(1);
  expect(close).toHaveBeenCalled();
});

it('이전 시스템 알림 준비가 늦어져도 최종 알림에는 최신 채팅을 표시한다', async () => {
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.mocked(document.hasFocus).mockReturnValue(false);
  window.localStorage.setItem(
    NOTIFICATION_PREFERENCES_KEY,
    JSON.stringify({ desktopNotifications: true }),
  );
  const registration = {
    showNotification: vi.fn().mockResolvedValue(undefined),
    getNotifications: vi.fn().mockResolvedValue([]),
  };
  let completeFirst = (_value: typeof registration): void => {};
  const firstRegistration = new Promise<typeof registration>((resolve) => {
    completeFirst = resolve;
  });
  const register = vi.fn().mockReturnValueOnce(firstRegistration).mockResolvedValue(registration);
  const serviceWorker = Object.assign(new EventTarget(), {
    register,
    ready: Promise.resolve(registration),
  });
  vi.stubGlobal('navigator', { serviceWorker });
  const { result } = setup();
  await act(async () =>
    result.current.notifyChat({ nickname: '민수', text: '먼저 온 채팅', sentAt: '1' }),
  );
  await act(async () =>
    result.current.notifyChat({ nickname: '서연', text: '가장 최근 채팅', sentAt: '2' }),
  );
  await act(async () => {
    completeFirst(registration);
  });
  expect(registration.showNotification).toHaveBeenLastCalledWith(
    'Convene · 회의 abc12xyz',
    expect.objectContaining({ body: '서연: 가장 최근 채팅' }),
  );
});
