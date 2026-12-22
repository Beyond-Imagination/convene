import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { submitBugReport, submitImprovementReport } from '@/shared/api/feedback.api';

import { FeedbackDialog, FeedbackPanel } from './FeedbackPanel';

vi.mock('@/shared/api/feedback.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api/feedback.api')>();
  return {
    ...actual,
    submitBugReport: vi.fn(),
    submitImprovementReport: vi.fn(),
    uploadFeedbackImage: vi.fn(),
  };
});

describe('FeedbackPanel', () => {
  beforeEach(() => {
    vi.mocked(submitBugReport).mockReset().mockResolvedValue(undefined);
    vi.mocked(submitImprovementReport).mockReset().mockResolvedValue(undefined);
  });

  it('버그 제보 탭으로 열고, 사용자가 적을 칸만 묻는다', () => {
    render(<FeedbackPanel />);
    expect(screen.getByRole('tab', { name: '버그 제보' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('무슨 일이 있었나요')).toBeInTheDocument();
    expect(screen.getByLabelText('어떻게 하면 다시 일어나나요')).toBeInTheDocument();
    expect(screen.queryByLabelText('브라우저')).not.toBeInTheDocument();
    expect(screen.getByText('사용 환경은 자동으로 함께 보내요')).toBeInTheDocument();
  });

  it('필수 칸을 채워야 보낼 수 있고, 보내면 접수 완료를 보여 준다', async () => {
    render(<FeedbackPanel />);
    const send = screen.getByRole('button', { name: '버그 제보 보내기' });
    expect(send).toBeDisabled();

    fireEvent.change(screen.getByLabelText('무슨 일이 있었나요'), {
      target: { value: '소리가 안 들려요' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '회의 화면' }));
    expect(send).toBeEnabled();

    fireEvent.click(send);
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(submitBugReport).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '하나 더 보내기' })).toBeInTheDocument();
  });

  it('개선 의견 탭으로 옮겨 개선 의견을 보낸다', async () => {
    render(<FeedbackPanel location="reports" />);
    fireEvent.click(screen.getByRole('tab', { name: '개선 의견' }));
    expect(screen.getByRole('tab', { name: '개선 의견' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('사용 환경은 자동으로 함께 보내요')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('무엇이 바뀌면 좋을까요'), {
      target: { value: '내 발언만 모아 보기' },
    });
    fireEvent.click(screen.getByRole('button', { name: '개선 의견 보내기' }));
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(submitImprovementReport).toHaveBeenCalledTimes(1);
  });

  it('접수에 실패하면 경고로 알린다', async () => {
    vi.mocked(submitBugReport).mockRejectedValueOnce(new Error('network'));
    render(<FeedbackPanel location="home" />);
    fireEvent.change(screen.getByLabelText('무슨 일이 있었나요'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: '버그 제보 보내기' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });
});

describe('FeedbackDialog', () => {
  it('회의 중 모달은 회의 화면을 골라 두고, 회의 코드를 자동 정보로 보여 준다', async () => {
    render(
      <FeedbackDialog
        isOpen
        onClose={vi.fn()}
        meetingCode="abc12xyz"
      />,
    );
    expect(screen.getByRole('dialog', { name: '피드백' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '회의 화면' })).toBeChecked();
    await waitFor(() => expect(screen.getByText('abc12xyz')).toBeInTheDocument());
  });

  it('닫혀 있으면 그리지 않는다', () => {
    render(
      <FeedbackDialog
        isOpen={false}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
