import { MeetingType } from '@/shared-kernel/domain/value-objects/meeting-type';
import { SummaryKind } from '@/shared-kernel/domain/value-objects/report-summary';

/** 회의 유형으로 요약 형식을 정한다. 자동(general)이면 `null` — 요약 전에 모델이 형식을 가른다. */
export function summaryKindFor(meetingType: MeetingType): SummaryKind | null {
  switch (meetingType) {
    case 'general':
      return null;
    case 'study':
    case 'seminar':
      return meetingType;
    case 'meeting':
    case 'retrospective':
    case 'weekly-sync':
      return 'meeting';
  }
}
