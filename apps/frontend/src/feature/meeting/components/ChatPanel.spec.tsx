import { fireEvent, render, screen, within } from '@testing-library/react';

import type { UseChatViewModel } from '@/feature/meeting/hooks/useChatViewModel';

import { ChatPanel } from './ChatPanel';

const baseVm = (overrides: Partial<UseChatViewModel> = {}): UseChatViewModel => ({
  messages: [],
  arrivals: 0,
  canSend: true,
  draft: '',
  setDraft: vi.fn(),
  submit: vi.fn(),
  ...overrides,
});

describe('ChatPanel View', () => {
  it('내 메시지와 상대 메시지의 URL을 새 탭 링크로 표시한다', () => {
    render(
      <ChatPanel
        {...baseVm({
          messages: [
            {
              nickname: '준',
              text: '자료 https://example.com/mine',
              sentAt: '2026-01-01T00:01:00.000Z',
            },
            {
              nickname: '아',
              text: '참고 http://example.com/theirs',
              sentAt: '2026-01-01T00:01:05.000Z',
            },
          ],
        })}
        myNickname="준"
      />,
    );

    const items = screen.getAllByTestId('chat-message');
    expect(items[0]).toHaveAttribute('data-mine', 'true');
    expect(items[1]).toHaveAttribute('data-mine', 'false');
    expect(within(items[0]).getByRole('link')).toHaveAttribute('href', 'https://example.com/mine');
    expect(within(items[1]).getByRole('link')).toHaveAttribute('href', 'http://example.com/theirs');
    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('메시지 목록을 닉네임+텍스트로 렌더한다', () => {
    render(
      <ChatPanel
        {...baseVm({
          messages: [
            { nickname: '준', text: '안녕', sentAt: '2026-01-01T00:01:00.000Z' },
            { nickname: '아', text: '하이', sentAt: '2026-01-01T00:01:05.000Z' },
          ],
        })}
      />,
    );
    const items = screen.getAllByTestId('chat-message');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('준');
    expect(items[0]).toHaveTextContent('안녕');
    expect(items[1]).toHaveTextContent('아');
    expect(items[1]).toHaveTextContent('하이');
  });

  it('myNickname과 같은 보낸이는 내 메시지(data-mine=true), 다르면 false로 구분한다', () => {
    render(
      <ChatPanel
        {...baseVm({
          messages: [
            { nickname: '준', text: '내거', sentAt: '2026-01-01T00:01:00.000Z' },
            { nickname: '아', text: '남거', sentAt: '2026-01-01T00:01:05.000Z' },
          ],
        })}
        myNickname="준"
      />,
    );
    const items = screen.getAllByTestId('chat-message');
    expect(items[0]).toHaveAttribute('data-mine', 'true');
    expect(items[1]).toHaveAttribute('data-mine', 'false');
  });

  it('hasUnread면 새 메시지 알림을 띄우고, 누르면 onJumpToLatest를 호출한다', () => {
    const onJumpToLatest = vi.fn();
    render(
      <ChatPanel
        {...baseVm()}
        hasUnread
        onJumpToLatest={onJumpToLatest}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /새 메시지/ }));
    expect(onJumpToLatest).toHaveBeenCalledTimes(1);
  });

  it('hasUnread가 아니면 새 메시지 알림이 없다', () => {
    render(<ChatPanel {...baseVm()} />);
    expect(screen.queryByRole('button', { name: /새 메시지/ })).not.toBeInTheDocument();
  });

  it('헤더의 닫기 버튼을 누르면 onClose를 호출한다', () => {
    const onClose = vi.fn();
    render(
      <ChatPanel
        {...baseVm()}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '채팅 닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('canSend=false 면 input과 버튼이 모두 비활성화된다', () => {
    render(<ChatPanel {...baseVm({ canSend: false })} />);
    expect(screen.getByLabelText('메시지')).toBeDisabled();
    expect(screen.getByRole('button', { name: '보내기' })).toBeDisabled();
  });

  it('draft가 빈 문자열이면 버튼은 비활성화된다 (전송 가능 상태와 무관)', () => {
    render(<ChatPanel {...baseVm({ canSend: true, draft: '' })} />);
    expect(screen.getByRole('button', { name: '보내기' })).toBeDisabled();
  });

  it('draft가 채워지면 버튼이 활성화되고 onChange가 setDraft 호출', () => {
    const setDraft = vi.fn();
    render(<ChatPanel {...baseVm({ draft: '안녕', setDraft })} />);
    expect(screen.getByRole('button', { name: '보내기' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('메시지'), { target: { value: '하이' } });
    expect(setDraft).toHaveBeenCalledWith('하이');
  });

  it('폼 submit 시 vm.submit 호출 (페이지 reload 없음)', () => {
    const submit = vi.fn();
    render(<ChatPanel {...baseVm({ draft: '안녕', submit })} />);
    fireEvent.submit(screen.getByRole('form', { name: 'chat-form' }));
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
