import { BugReportRequest, ImprovementReportRequest } from '@convene/shared-interfaces';

export const NOTION_FEEDBACK = Symbol('NOTION_FEEDBACK');

/** 종류(kind)로 버그 제보·개선 의견을 가른다. 같은 경로로 접수돼 같은 DB에 쌓인다. */
export type FeedbackSubmission =
  | ({ readonly kind: 'bug' } & BugReportRequest)
  | ({ readonly kind: 'improvement' } & ImprovementReportRequest);

export type FeedbackIssue = FeedbackSubmission & { readonly reportedAt: Date };

export interface FeedbackImage {
  readonly filename: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export interface NotionFeedbackPort {
  createIssue(issue: FeedbackIssue): Promise<void>;
  /** 노션 파일 업로드에 올리고 그 id 를 돌려준다. 이슈 본문 이미지 블록이 이 id 를 가리킨다. */
  uploadImage(image: FeedbackImage): Promise<string>;
}
