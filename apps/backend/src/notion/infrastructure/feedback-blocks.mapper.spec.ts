import { FeedbackIssue } from '@/notion/domain/ports/notion-feedback.port';

import { buildFeedbackPage } from './feedback-blocks.mapper';

type BugIssue = Extract<FeedbackIssue, { kind: 'bug' }>;
type ImprovementIssue = Extract<FeedbackIssue, { kind: 'improvement' }>;

const REPORTED_AT = new Date('2026-10-14T05:30:00.000Z');

const bug = (overrides: Partial<BugIssue> = {}): BugIssue => ({
  kind: 'bug',
  summary: '회의에 입장했는데 상대방 소리가 들리지 않았습니다.',
  locations: ['meeting'],
  imageUploadIds: [],
  reportedAt: REPORTED_AT,
  ...overrides,
});

const improvement = (overrides: Partial<ImprovementIssue> = {}): ImprovementIssue => ({
  kind: 'improvement',
  summary: '회의록에서 내 발언만 모아 보고 싶어요',
  locations: ['reports'],
  imageUploadIds: [],
  reportedAt: REPORTED_AT,
  ...overrides,
});

type Block = { type: string } & Record<string, unknown>;

const textOf = (block: Block): string => {
  const body = block[block.type] as { rich_text?: Array<{ text: { content: string } }> };
  return (body.rich_text ?? []).map((r) => r.text.content).join('');
};

const headingsOf = (children: ReadonlyArray<Block>): string[] =>
  children.filter((b) => b.type === 'heading_3').map(textOf);

const sectionAfter = (children: ReadonlyArray<Block>, heading: string): Block[] => {
  const start = children.findIndex((b) => b.type === 'heading_3' && textOf(b) === heading);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = children.slice(start + 1);
  const end = rest.findIndex((b) => b.type === 'heading_3' || b.type === 'divider');
  return end === -1 ? rest : rest.slice(0, end);
};

describe('buildFeedbackPage — 버그 제보', () => {
  it('노션 유형은 버그다', () => {
    expect(buildFeedbackPage(bug()).typeOption).toBe('버그');
  });

  it('제목은 [버그] 와 무슨 일이 있었나요의 첫 줄이고, 길면 줄인다', () => {
    expect(buildFeedbackPage(bug({ summary: '소리가 안 들려요\n둘째 줄' })).title).toBe(
      '[버그] 소리가 안 들려요',
    );
    const long = buildFeedbackPage(bug({ summary: '가'.repeat(200) })).title;
    expect(long.length).toBeLessThanOrEqual(90);
    expect(long.endsWith('…')).toBe(true);
  });

  it('양식 순서대로 섹션을 두고, 자동 수집한 사용 환경은 맨 뒤에 둔다', () => {
    expect(headingsOf(buildFeedbackPage(bug()).children)).toEqual([
      '무슨 일이 있었나요',
      '어디서 발생했나요',
      '어떻게 하면 다시 일어나나요',
      '화면 캡쳐',
      '사용 환경',
    ]);
  });

  it('발생 위치는 전체 선택지를 체크박스로 두고 고른 것만 체크한다', () => {
    const { children } = buildFeedbackPage(
      bug({ locations: ['meeting', 'other'], otherLocation: '설정 화면' }),
    );
    const todos = sectionAfter(children, '어디서 발생했나요');
    expect(todos.every((b) => b.type === 'to_do')).toBe(true);
    const checked = todos.filter((b) => (b.to_do as { checked: boolean }).checked).map(textOf);
    expect(checked).toEqual(['회의 화면', '그 외: 설정 화면']);
    expect(todos).toHaveLength(5);
  });

  it('재현 방법은 문단으로 옮기고, 비어 있으면 입력 없음으로 남긴다', () => {
    const filled = sectionAfter(
      buildFeedbackPage(bug({ reproduce: '공유 중 카메라를 끈다' })).children,
      '어떻게 하면 다시 일어나나요',
    );
    expect(filled.map(textOf)).toEqual(['공유 중 카메라를 끈다']);

    const empty = sectionAfter(buildFeedbackPage(bug()).children, '어떻게 하면 다시 일어나나요');
    expect(empty.map(textOf)).toEqual(['(입력 없음)']);
  });

  it('사용 환경은 값이 있는 항목만 적고, 하나도 없으면 알 수 없음으로 둔다', () => {
    const { children } = buildFeedbackPage(
      bug({ meetingCode: 'abc12xyz', browser: 'Chrome 141', viewport: '390×844 · 3x' }),
    );
    expect(sectionAfter(children, '사용 환경').map(textOf)).toEqual([
      '회의 코드: abc12xyz',
      '브라우저: Chrome 141',
      '화면: 390×844 · 3x',
    ]);
    expect(sectionAfter(buildFeedbackPage(bug()).children, '사용 환경').map(textOf)).toEqual([
      '(알 수 없음)',
    ]);
  });

  it('업로드한 이미지는 화면 캡쳐 섹션에 file_upload 이미지 블록으로 붙인다', () => {
    const shots = sectionAfter(
      buildFeedbackPage(bug({ imageUploadIds: ['fu-1', 'fu-2'] })).children,
      '화면 캡쳐',
    );
    expect(shots).toEqual([
      { type: 'image', image: { type: 'file_upload', file_upload: { id: 'fu-1' } } },
      { type: 'image', image: { type: 'file_upload', file_upload: { id: 'fu-2' } } },
    ]);
  });

  it('마지막에 Convene 에서 접수된 시각을 남긴다', () => {
    const { children } = buildFeedbackPage(bug());
    expect(textOf(children[children.length - 1])).toContain('2026-10-14T05:30:00.000Z');
  });
});

describe('buildFeedbackPage — 개선 의견', () => {
  it('노션 유형은 개선이다', () => {
    expect(buildFeedbackPage(improvement()).typeOption).toBe('개선');
  });

  it('제목은 [개선] 과 바라는 점의 첫 줄이다', () => {
    expect(buildFeedbackPage(improvement({ summary: '다크 모드\n둘째 줄' })).title).toBe(
      '[개선] 다크 모드',
    );
  });

  it('양식 순서대로 섹션을 둔다', () => {
    expect(headingsOf(buildFeedbackPage(improvement()).children)).toEqual([
      '무엇이 바뀌면 좋을까요',
      '어느 화면에 관한 의견인가요',
      '왜 필요한가요',
      '참고 이미지',
    ]);
  });

  it('왜 필요한가요·이미지가 비어 있으면 입력 없음으로 남긴다', () => {
    const { children } = buildFeedbackPage(improvement());
    expect(sectionAfter(children, '왜 필요한가요').map(textOf)).toEqual(['(입력 없음)']);
    expect(sectionAfter(children, '참고 이미지').map(textOf)).toEqual(['(입력 없음)']);
  });

  it('화면은 버그 제보와 같은 체크박스로 남긴다', () => {
    const todos = sectionAfter(
      buildFeedbackPage(improvement()).children,
      '어느 화면에 관한 의견인가요',
    );
    expect(todos.filter((b) => (b.to_do as { checked: boolean }).checked).map(textOf)).toEqual([
      '회의록',
    ]);
  });

  it('마지막에 Convene 에서 접수된 시각을 남긴다', () => {
    const { children } = buildFeedbackPage(improvement());
    expect(textOf(children[children.length - 1])).toContain('2026-10-14T05:30:00.000Z');
  });
});
