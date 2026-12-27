import { act, fireEvent, render, screen } from '@testing-library/react';

import {
  MeetingNotificationsContext,
  type MeetingNotificationsViewModel,
  useMeetingNotifications,
} from '../hooks/useMeetingNotificationsViewModel';
import { MeetingNotifications, MeetingNotificationsProvider } from './MeetingNotifications';

function ShowChatNoticeButton() {
  const notifications = useMeetingNotifications();
  return (
    <button
      type="button"
      onClick={() =>
        notifications?.notifyChat({ nickname: '민수', text: '자료 확인 부탁드려요', sentAt: '1' })
      }
    >
      채팅 알림 표시
    </button>
  );
}

it('채팅 미리보기에서 보기와 닫기를 각각 실행하고 개수 버튼은 만들지 않는다', () => {
  const vm: MeetingNotificationsViewModel = {
    notice: { kind: 'chat', text: '민수: 자료 확인 부탁드려요' },
    isClosing: false,
    isActive: true,
    unreadCount: 6,
    readRequest: 0,
    fullscreenTarget: null,
    notifyChat: vi.fn(),
    setUnreadCount: vi.fn(),
    setNoticeElement: vi.fn(),
    setInteraction: vi.fn(),
    dismiss: vi.fn(),
    openChat: vi.fn(),
  };
  const { container, rerender } = render(
    <MeetingNotificationsContext.Provider value={vm}>
      <MeetingNotifications />
    </MeetingNotificationsContext.Provider>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('민수: 자료 확인 부탁드려요');
  expect(screen.queryByRole('button', { name: /새 메시지/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '보기' }));
  fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
  expect(vm.openChat).toHaveBeenCalledOnce();
  expect(vm.dismiss).toHaveBeenCalledOnce();

  rerender(
    <MeetingNotificationsContext.Provider value={{ ...vm, notice: null }}>
      <MeetingNotifications />
    </MeetingNotificationsContext.Provider>,
  );
  expect(container).toBeEmptyDOMElement();
});

it('팝업에서 마우스와 포커스가 모두 벗어난 뒤부터 다시 세 초를 센다', () => {
  vi.useFakeTimers();
  const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const { unmount } = render(
    <MeetingNotificationsProvider
      socket={null}
      onOpenChat={vi.fn()}
    >
      <ShowChatNoticeButton />
      <MeetingNotifications />
    </MeetingNotificationsProvider>,
  );
  try {
    const trigger = screen.getByRole('button', { name: '채팅 알림 표시' });
    fireEvent.click(trigger);
    const notice = screen.getByRole('status');
    const openChat = screen.getByRole('button', { name: '보기' });
    const close = screen.getByRole('button', { name: '알림 닫기' });

    act(() => vi.advanceTimersByTime(2700));
    fireEvent.pointerOver(notice, { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status')).toHaveAttribute('data-closing', 'false');

    act(() => openChat.focus());
    fireEvent.pointerOut(notice, { pointerType: 'mouse', relatedTarget: trigger });
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status')).toHaveAttribute('data-closing', 'false');

    act(() => close.focus());
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status')).toHaveAttribute('data-closing', 'false');

    act(() => trigger.focus());
    act(() => vi.advanceTimersByTime(2799));
    expect(notice).toHaveAttribute('data-closing', 'false');
    act(() => vi.advanceTimersByTime(1));
    expect(notice).toHaveAttribute('data-closing', 'true');
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  } finally {
    unmount();
    hasFocus.mockRestore();
    vi.useRealTimers();
  }
});

it('공유 화면 전체화면 중에는 해당 화면 안에 알림을 표시한다', () => {
  const target = document.createElement('div');
  document.body.append(target);
  const nickname = '가'.repeat(30);
  const vm: MeetingNotificationsViewModel = {
    notice: { kind: 'join', nickname },
    isClosing: false,
    isActive: true,
    unreadCount: 0,
    readRequest: 0,
    fullscreenTarget: target,
    notifyChat: vi.fn(),
    setUnreadCount: vi.fn(),
    setNoticeElement: vi.fn(),
    setInteraction: vi.fn(),
    dismiss: vi.fn(),
    openChat: vi.fn(),
  };
  const { unmount } = render(
    <MeetingNotificationsContext.Provider value={vm}>
      <MeetingNotifications />
    </MeetingNotificationsContext.Provider>,
  );
  const notice = screen.getByRole('status');
  expect(target).toContainElement(notice);
  expect(notice).toHaveTextContent(`${nickname}님이 입장했습니다`);
  expect(screen.getByText(nickname)).toHaveClass('truncate');
  expect(screen.getByText('님이 입장했습니다')).toHaveClass('shrink-0');
  unmount();
  expect(target).toBeEmptyDOMElement();
  target.remove();
});
