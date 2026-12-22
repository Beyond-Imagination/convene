/**
 * 피드백(버그 제보·개선 의견) wire format. 프론트 폼과 백엔드 DTO·노션 본문이 같은 값을 쓴다.
 *
 * 이미지는 먼저 `POST /bug-reports/images` 로 한 장씩 올려 uploadId 를 받고,
 * 본문 `POST /bug-reports` · `POST /improvement-reports` 에 그 id 들을 싣는다.
 */

export const FEEDBACK_KINDS = ['bug', 'improvement'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_LOCATIONS = ['home', 'meeting', 'reports', 'notion-card', 'other'] as const;
export type FeedbackLocation = (typeof FEEDBACK_LOCATIONS)[number];

export const FEEDBACK_LOCATION_LABELS: Readonly<Record<FeedbackLocation, string>> = {
  home: '홈 (회의 만들기·입장)',
  meeting: '회의 화면',
  reports: '회의록',
  'notion-card': '노션 회의 카드',
  other: '그 외',
};

export const FEEDBACK_LIMITS = {
  summaryMax: 300,
  /** 노션 rich text 한 덩어리 상한(2000자)에 맞춘다. */
  textMax: 2000,
  shortTextMax: 200,
  imagesMax: 5,
  /** 무료 워크스페이스의 노션 파일 업로드 상한. */
  imageBytesMax: 5 * 1024 * 1024,
  imageTypes: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
} as const;

/** 두 종류가 같이 받는 칸. */
export interface FeedbackRequestBase {
  /** 무슨 일이 있었나요 / 무엇이 바뀌면 좋을까요 — 이슈 제목에도 쓴다. */
  readonly summary: string;
  readonly locations: ReadonlyArray<FeedbackLocation>;
  /** locations 에 'other' 가 있을 때의 설명. */
  readonly otherLocation?: string;
  readonly imageUploadIds: ReadonlyArray<string>;
}

/** 사용자가 더 적는 칸은 reproduce 뿐이고, 나머지는 브라우저가 채운다. */
export interface BugReportRequest extends FeedbackRequestBase {
  /** 다시 일어나게 하는 방법·기대한 동작. */
  readonly reproduce?: string;
  readonly meetingCode?: string;
  readonly device?: string;
  readonly browser?: string;
  readonly network?: string;
  /** 예) `390×844 · 3x` */
  readonly viewport?: string;
  readonly language?: string;
}

export interface ImprovementReportRequest extends FeedbackRequestBase {
  /** 왜 필요한가요. */
  readonly reason?: string;
}

export interface FeedbackImageUploadResponse {
  readonly uploadId: string;
}
