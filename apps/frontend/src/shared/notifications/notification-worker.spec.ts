import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';

it('시스템 알림 클릭은 기존 회의 탭을 찾아 포커스를 옮기고 채팅 열기를 전달한다', async () => {
  const addEventListener = vi.fn();
  const focus = vi.fn().mockResolvedValue(undefined);
  const postMessage = vi.fn();
  const openWindow = vi.fn();
  const self = {
    addEventListener,
    location: { origin: 'https://convene.example' },
    clients: {
      matchAll: vi
        .fn()
        .mockResolvedValue([
          { url: 'https://convene.example/meetings/abc12xyz', focus, postMessage },
        ]),
      openWindow,
    },
  };
  const source = readFileSync('public/notification-worker.js', 'utf8');
  runInNewContext(source, { self, URL });
  const onClick = addEventListener.mock.calls.find(([type]) => type === 'notificationclick')?.[1];
  const close = vi.fn();
  const waitUntil = vi.fn();
  onClick({
    notification: { close, data: { code: 'abc12xyz', url: '/meetings/abc12xyz/?chat=open' } },
    waitUntil,
  });
  await waitUntil.mock.calls[0][0];
  expect(close).toHaveBeenCalledOnce();
  expect(focus).toHaveBeenCalledOnce();
  expect(postMessage).toHaveBeenCalledWith({ type: 'convene:open-chat', code: 'abc12xyz' });
  expect(openWindow).not.toHaveBeenCalled();
});
