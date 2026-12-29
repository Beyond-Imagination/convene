import { act, renderHook } from '@testing-library/react';

import { useFeedbackViewModel } from './useFeedbackViewModel';

describe('useFeedbackViewModel', () => {
  it('버그 제보 탭으로 연다', () => {
    const { result } = renderHook(() => useFeedbackViewModel());
    expect(result.current.tab).toBe('bug');
  });

  it('탭을 옮기면 들어오는 방향을 함께 알려 준다', () => {
    const { result } = renderHook(() => useFeedbackViewModel());
    act(() => result.current.selectTab('improvement'));
    expect(result.current.tab).toBe('improvement');
    expect(result.current.direction).toBe('right');
    act(() => result.current.selectTab('bug'));
    expect(result.current.direction).toBe('left');
  });

  it('회의 중에 열면 두 양식 모두 회의 화면을 골라 둔다', () => {
    const { result } = renderHook(() =>
      useFeedbackViewModel({ meetingCode: 'abc12xyz', location: 'meeting' }),
    );
    expect(result.current.bug.locations).toEqual(['meeting']);
    expect(result.current.improvement.locations).toEqual(['meeting']);
  });
});
