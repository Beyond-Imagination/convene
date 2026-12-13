import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  showChatNotification,
} from './browser-notifications';

afterEach(() => vi.unstubAllGlobals());

it('시스템 알림은 소리 없이 한 회의의 같은 알림을 갱신하고 클릭으로 채팅을 연다', async () => {
  const close = vi.fn();
  const onOpen = vi.fn();
  const create = vi.fn();
  class FakeNotification {
    static permission = 'granted';
    onclick: (() => void) | null = null;
    close = close;
    constructor(title: string, options: NotificationOptions) {
      create(title, options, this);
    }
  }
  vi.stubGlobal('Notification', FakeNotification);
  const handle = await showChatNotification({
    code: 'abc12xyz',
    title: '주간 회의',
    body: '민수: 안녕하세요',
    onOpen,
  });
  expect(create).toHaveBeenCalledWith(
    'Convene · 주간 회의',
    expect.objectContaining({
      body: '민수: 안녕하세요',
      tag: 'convene-chat:abc12xyz',
      silent: true,
    }),
    expect.anything(),
  );
  const instance = create.mock.calls[0][2];
  instance.onclick();
  expect(onOpen).toHaveBeenCalledTimes(1);
  await handle?.close();
  expect(close).toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('서비스 워커 알림은 활성화를 기다리고 이전 알림을 닫아도 새 알림은 유지한다', async () => {
  vi.stubGlobal('Notification', { permission: 'granted' });
  const matchingClose = vi.fn();
  const newerClose = vi.fn();
  const registration = {
    showNotification: vi.fn().mockResolvedValue(undefined),
    getNotifications: vi.fn(),
  };
  const register = vi.fn().mockResolvedValue(registration);
  vi.stubGlobal('navigator', { serviceWorker: { register, ready: Promise.resolve(registration) } });
  const handle = await showChatNotification({
    code: 'abc12xyz',
    title: null,
    body: '민수: 안녕',
    onOpen: vi.fn(),
  });
  const options = registration.showNotification.mock.calls[0][1];
  registration.getNotifications.mockResolvedValue([
    { data: options.data, close: matchingClose },
    { data: { notificationId: 'newer' }, close: newerClose },
  ]);
  await handle?.close();
  expect(register).toHaveBeenCalledWith('/notification-worker.js');
  expect(matchingClose).toHaveBeenCalledOnce();
  expect(newerClose).not.toHaveBeenCalled();
});

it('지원하지 않거나 거부한 환경에서는 권한 요청과 알림 생성을 하지 않는다', async () => {
  vi.stubGlobal('Notification', undefined);
  expect(getBrowserNotificationPermission()).toBe('unsupported');
  vi.stubGlobal('Notification', { permission: 'denied', requestPermission: vi.fn() });
  expect(await requestBrowserNotificationPermission()).toBe('denied');
  expect(Notification.requestPermission).not.toHaveBeenCalled();
  expect(
    await showChatNotification({ code: 'abc12xyz', title: null, body: '안녕', onOpen: vi.fn() }),
  ).toBeNull();
});
