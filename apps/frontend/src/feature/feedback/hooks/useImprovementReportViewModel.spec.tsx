import { act, renderHook, waitFor } from '@testing-library/react';

import { submitImprovementReport, uploadFeedbackImage } from '@/shared/api/feedback.api';

import { useImprovementReportViewModel } from './useImprovementReportViewModel';

vi.mock('@/shared/api/feedback.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api/feedback.api')>();
  return { ...actual, submitImprovementReport: vi.fn(), uploadFeedbackImage: vi.fn() };
});

describe('useImprovementReportViewModel', () => {
  beforeEach(() => {
    vi.mocked(submitImprovementReport).mockReset().mockResolvedValue(undefined);
    vi.mocked(uploadFeedbackImage).mockReset().mockResolvedValue('fu-1');
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }),
    );
  });

  it('바라는 점과 화면이 있어야 보낼 수 있다', () => {
    const { result } = renderHook(() => useImprovementReportViewModel());
    act(() => result.current.setField('summary', '다크 모드'));
    expect(result.current.canSubmit).toBe(false);
    act(() => result.current.toggleLocation('reports'));
    expect(result.current.canSubmit).toBe(true);
  });

  it('보내면 이미지를 올리고, 왜 필요한가요를 reason 으로 싣는다', async () => {
    const { result } = renderHook(() => useImprovementReportViewModel({ location: 'meeting' }));
    act(() => {
      result.current.setField('summary', ' 다크 모드 ');
      result.current.setField('detail', ' 밤에 눈부셔요 ');
      result.current.addImages([new File([new Uint8Array(1)], 'a.png', { type: 'image/png' })]);
    });
    await act(() => result.current.submit());

    expect(uploadFeedbackImage).toHaveBeenCalledTimes(1);
    expect(submitImprovementReport).toHaveBeenCalledWith({
      summary: '다크 모드',
      locations: ['meeting'],
      otherLocation: undefined,
      reason: '밤에 눈부셔요',
      imageUploadIds: ['fu-1'],
    });
    expect(result.current.status).toBe('done');
  });

  it('reset 하면 비운다', async () => {
    const { result } = renderHook(() => useImprovementReportViewModel({ location: 'home' }));
    act(() => result.current.setField('summary', 'x'));
    await act(() => result.current.submit());
    act(() => result.current.reset());
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.fields.summary).toBe('');
  });
});
