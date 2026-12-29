import {
  type BugReportRequest,
  FEEDBACK_LOCATION_LABELS,
  FEEDBACK_LOCATIONS,
  type FeedbackKind,
  type FeedbackRequestBase,
} from '@convene/shared-interfaces';

import { FeedbackIssue } from '@/notion/domain/ports/notion-feedback.port';

type NotionBlock = { type: string } & Record<string, unknown>;

interface NotionIssuePage {
  readonly title: string;
  /** 이슈 DB `유형` 속성에 넣을 옵션. */
  readonly typeOption: string;
  readonly children: ReadonlyArray<NotionBlock>;
}

const TITLE_MAX = 80;
const EMPTY = '(입력 없음)';
const UNKNOWN = '(알 수 없음)';

const richText = (content: string) => [{ type: 'text', text: { content } }];

const block = (type: string, body: Record<string, unknown>): NotionBlock => ({
  type,
  [type]: body,
});

const heading = (content: string) => block('heading_3', { rich_text: richText(content) });
const paragraph = (content: string) => block('paragraph', { rich_text: richText(content) });
const bullet = (content: string) => block('bulleted_list_item', { rich_text: richText(content) });
const todo = (content: string, checked: boolean) =>
  block('to_do', { rich_text: richText(content), checked });
const image = (uploadId: string) =>
  block('image', { type: 'file_upload', file_upload: { id: uploadId } });

const present = (value: string | undefined): value is string =>
  value !== undefined && value.trim().length > 0;

const orEmpty = (value: string | undefined): string => (present(value) ? value.trim() : EMPTY);

function toTitle(prefix: string, summary: string): string {
  const firstLine = summary.trim().split('\n')[0].trim();
  return firstLine.length > TITLE_MAX
    ? `${prefix}${firstLine.slice(0, TITLE_MAX - 1)}…`
    : `${prefix}${firstLine}`;
}

function locationBlocks(report: FeedbackRequestBase): NotionBlock[] {
  return FEEDBACK_LOCATIONS.map((location) => {
    const label = FEEDBACK_LOCATION_LABELS[location];
    const text =
      location === 'other' && present(report.otherLocation)
        ? `${label}: ${report.otherLocation.trim()}`
        : label;
    return todo(text, report.locations.includes(location));
  });
}

const imageBlocks = (uploadIds: ReadonlyArray<string>): NotionBlock[] =>
  uploadIds.length === 0 ? [paragraph(EMPTY)] : uploadIds.map(image);

function environmentBlocks(report: BugReportRequest): NotionBlock[] {
  const rows: ReadonlyArray<readonly [string, string | undefined]> = [
    ['회의 코드', report.meetingCode],
    ['기기 / OS', report.device],
    ['브라우저', report.browser],
    ['네트워크', report.network],
    ['화면', report.viewport],
    ['언어', report.language],
  ];
  const filled = rows.filter((row): row is readonly [string, string] => present(row[1]));
  return filled.length === 0
    ? [paragraph(UNKNOWN)]
    : filled.map(([label, value]) => bullet(`${label}: ${value.trim()}`));
}

/** 종류마다 다른 건 문구와 노션 유형뿐이다. 섹션 순서는 양식과 같다. */
const LAYOUT: Readonly<
  Record<
    FeedbackKind,
    {
      readonly titlePrefix: string;
      readonly typeOption: string;
      readonly label: string;
      readonly headings: readonly [string, string, string, string];
    }
  >
> = {
  bug: {
    titlePrefix: '[버그] ',
    typeOption: '버그',
    label: '버그 제보',
    headings: [
      '무슨 일이 있었나요',
      '어디서 발생했나요',
      '어떻게 하면 다시 일어나나요',
      '화면 캡쳐',
    ],
  },
  improvement: {
    titlePrefix: '[개선] ',
    typeOption: '개선',
    label: '개선 의견',
    headings: [
      '무엇이 바뀌면 좋을까요',
      '어느 화면에 관한 의견인가요',
      '왜 필요한가요',
      '참고 이미지',
    ],
  },
};

/** 피드백을 노션 이슈의 제목·유형·본문 블록으로 옮긴다. 버그는 자동 수집한 사용 환경을 맨 뒤에 붙인다. */
export function buildFeedbackPage(issue: FeedbackIssue): NotionIssuePage {
  const layout = LAYOUT[issue.kind];
  const [summaryHeading, locationHeading, detailHeading, imageHeading] = layout.headings;
  const detail = issue.kind === 'bug' ? issue.reproduce : issue.reason;
  const environment =
    issue.kind === 'bug' ? [heading('사용 환경'), ...environmentBlocks(issue)] : [];
  return {
    title: toTitle(layout.titlePrefix, issue.summary),
    typeOption: layout.typeOption,
    children: [
      heading(summaryHeading),
      paragraph(issue.summary.trim()),
      heading(locationHeading),
      ...locationBlocks(issue),
      heading(detailHeading),
      paragraph(orEmpty(detail)),
      heading(imageHeading),
      ...imageBlocks(issue.imageUploadIds),
      ...environment,
      block('divider', {}),
      paragraph(`Convene ${layout.label}로 접수됨 · ${issue.reportedAt.toISOString()}`),
    ],
  };
}
