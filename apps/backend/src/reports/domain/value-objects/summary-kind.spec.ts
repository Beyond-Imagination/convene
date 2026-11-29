import { summaryKindFor } from './summary-kind';

describe('summaryKindFor', () => {
  it('자동(general)이면 null — 모델이 먼저 형식을 가른다', () => {
    expect(summaryKindFor('general')).toBeNull();
  });

  it('스터디·세미나는 그 형식으로 요약한다', () => {
    expect(summaryKindFor('study')).toBe('study');
    expect(summaryKindFor('seminar')).toBe('seminar');
  });

  it.each(['meeting', 'retrospective', 'weekly-sync'] as const)(
    '%s는 회의 형식으로 요약한다',
    (meetingType) => {
      expect(summaryKindFor(meetingType)).toBe('meeting');
    },
  );
});
