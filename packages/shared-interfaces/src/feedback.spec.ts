import { describe, expect, it } from 'vitest';

import {
  type BugReportRequest,
  FEEDBACK_KINDS,
  FEEDBACK_LIMITS,
  FEEDBACK_LOCATION_LABELS,
  FEEDBACK_LOCATIONS,
  type ImprovementReportRequest,
} from './feedback.js';

describe('Feedback wire format', () => {
  it('피드백 종류는 버그 제보·개선 의견 두 가지다', () => {
    expect(FEEDBACK_KINDS).toEqual(['bug', 'improvement']);
  });

  it('화면 위치마다 사람이 읽는 이름이 있다', () => {
    for (const location of FEEDBACK_LOCATIONS) {
      expect(FEEDBACK_LOCATION_LABELS[location].length).toBeGreaterThan(0);
    }
  });

  it('이미지 상한은 노션 무료 업로드 상한(5MB) 이하다', () => {
    expect(FEEDBACK_LIMITS.imageBytesMax).toBeLessThanOrEqual(5 * 1024 * 1024);
    expect(FEEDBACK_LIMITS.imageTypes).toContain('image/png');
  });

  it('버그 제보는 필수 항목만으로 요청을 만들 수 있다', () => {
    const request: BugReportRequest = {
      summary: '소리가 안 들려요',
      locations: ['meeting'],
      imageUploadIds: [],
    };
    expect(request.locations).toEqual(['meeting']);
  });

  it('개선 의견은 필수 항목만으로 요청을 만들 수 있다', () => {
    const request: ImprovementReportRequest = {
      summary: '내 발언만 모아 보고 싶어요',
      locations: ['reports'],
      imageUploadIds: [],
    };
    expect(request.locations).toEqual(['reports']);
  });
});
