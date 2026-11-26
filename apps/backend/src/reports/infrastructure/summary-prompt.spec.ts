import { TranscriptSegment, transcriptSegment } from '@/reports/domain/entries/transcript-segment';
import { ChatEntry, chatEntry } from '@/shared-kernel/domain/value-objects/chat-entry';
import { SUMMARY_KINDS, SummaryKind } from '@/shared-kernel/domain/value-objects/report-summary';

import {
  buildClassifyPrompt,
  buildPrompt,
  CLASSIFY_JSON_SCHEMA,
  parseSummaryKind,
  parseSummaryResponse,
  summaryGeminiSchema,
  summaryJsonSchema,
} from './summary-prompt';

/**
 * 프롬프트 한 줄에 붙는 메타데이터가 발화 본문만큼 길어 입력 토큰을 잡아먹는다.
 * 아래 스펙은 "무엇을 덜어냈는가"를 고정한다 — 발화 본문 자체는 손대지 않는다.
 */
describe('buildPrompt', () => {
  const startedAt = new Date('2026-05-21T10:00:00Z');
  const meta = {
    meetingId: '3f9a1c2e-8b4d-4f6a-9e21-7c5d0a8b1234',
    code: 'abc12xyz',
    startedAt,
    endedAt: new Date('2026-05-21T10:30:00Z'),
  };

  const build = (
    transcript: ReadonlyArray<TranscriptSegment>,
    chat: ReadonlyArray<ChatEntry> = [],
  ): string => buildPrompt({ transcript, chat, meta });

  const afterStart = (seconds: number): Date => new Date(startedAt.getTime() + seconds * 1000);

  it('발화 시각을 mm:ss로만 적고 종료 시각은 넣지 않는다', () => {
    const prompt = build([
      transcriptSegment({
        speaker: 'alice',
        text: 'OAuth 다음 분기 확정',
        startMs: 63_000,
        endMs: 70_000,
      }),
    ]);

    expect(prompt).toContain('[01:03]');
    expect(prompt).not.toContain('63000');
    expect(prompt).not.toContain('70000');
    expect(prompt).not.toContain('ms~');
  });

  it('한 시간이 넘어가면 분이 계속 누적된다', () => {
    const prompt = build([
      transcriptSegment({
        speaker: 'alice',
        text: '마무리하죠',
        startMs: 4_505_000,
        endMs: 4_510_000,
      }),
    ]);

    expect(prompt).toContain('[75:05]');
  });

  it('같은 화자의 연속 발화를 한 줄로 합친다', () => {
    const prompt = build([
      transcriptSegment({
        speaker: 'alice',
        text: '그건 다음 스프린트로',
        startMs: 0,
        endMs: 3_000,
      }),
      transcriptSegment({
        speaker: 'alice',
        text: '넘기는 게 좋겠어요',
        startMs: 3_000,
        endMs: 6_000,
      }),
    ]);

    const utterances = prompt.split('\n').filter((line) => line.includes('alice:'));
    expect(utterances).toHaveLength(1);
    expect(utterances[0]).toContain('그건 다음 스프린트로');
    expect(utterances[0]).toContain('넘기는 게 좋겠어요');
    // 합쳐진 줄의 시각은 첫 발화 기준이다.
    expect(utterances[0]).toContain('[00:00]');
  });

  it('화자가 바뀌면 줄을 나눈다', () => {
    const prompt = build([
      transcriptSegment({ speaker: 'alice', text: '어떻게 생각하세요', startMs: 0, endMs: 3_000 }),
      transcriptSegment({ speaker: 'bob', text: '동의합니다', startMs: 3_000, endMs: 5_000 }),
      transcriptSegment({
        speaker: 'alice',
        text: '그럼 그렇게 가죠',
        startMs: 5_000,
        endMs: 8_000,
      }),
    ]);

    const utterances = prompt.split('\n').filter((line) => /\[\d+:\d{2}\] (alice|bob):/.test(line));
    expect(utterances).toHaveLength(3);
  });

  it('speaker가 없는 발화는 unknown으로 적는다', () => {
    const prompt = build([transcriptSegment({ text: '누군가의 발화', startMs: 0, endMs: 2_000 })]);

    expect(prompt).toContain('unknown:');
  });

  it('채팅 시각을 회의 시작 기준 상대 시각으로 적는다', () => {
    const prompt = build(
      [],
      [chatEntry({ nickname: 'carol', text: '회의록 부탁드려요', sentAt: afterStart(90) })],
    );

    expect(prompt).toContain('[01:30] carol: 회의록 부탁드려요');
    expect(prompt).not.toContain('2026-05-21T10:01:30');
  });

  it('회의 시작 전에 온 채팅은 00:00으로 적는다', () => {
    const prompt = build(
      [],
      [chatEntry({ nickname: 'carol', text: '먼저 들어와 있어요', sentAt: afterStart(-120) })],
    );

    expect(prompt).toContain('[00:00] carol:');
  });

  it('요약에 쓰이지 않는 meetingId는 넣지 않는다', () => {
    const prompt = build([]);

    expect(prompt).not.toContain(meta.meetingId);
    expect(prompt).toContain(meta.code);
  });

  it('발화·채팅이 없어도 각 섹션을 유지한다', () => {
    const prompt = build([]);

    expect(prompt).toContain('(no utterances)');
    expect(prompt).toContain('(no chat)');
  });

  it('출력 구조 지시는 그대로 유지한다', () => {
    const prompt = build([]);

    expect(prompt).toContain('Output format');
    expect(prompt).toContain('Korean');
    expect(prompt).toContain('"keyTopics"');
  });
});

/** 스키마를 필드 이름·필수 여부·타입만 남긴 꼴로 줄인다. 두 표기법이 같은 계약인지 비교하는 데 쓴다. */
function contractOf(schema: unknown): unknown {
  const node = schema as {
    type: string;
    properties?: Record<string, unknown>;
    items?: unknown;
    required?: readonly string[];
  };
  const type = node.type.toLowerCase();
  if (type === 'object') {
    const properties = node.properties ?? {};
    return {
      type,
      required: [...(node.required ?? [])].sort(),
      properties: Object.fromEntries(
        Object.keys(properties)
          .sort()
          .map((key) => [key, contractOf(properties[key])]),
      ),
    };
  }
  if (type === 'array') return { type, items: contractOf(node.items) };
  return { type };
}

function objectNodes(schema: unknown): Array<Record<string, unknown>> {
  const node = schema as Record<string, unknown>;
  const children = [
    ...Object.values((node.properties as Record<string, unknown> | undefined) ?? {}),
    ...(node.items === undefined ? [] : [node.items]),
  ];
  return [...(node.type === 'object' ? [node] : []), ...children.flatMap(objectNodes)];
}

const FIELDS: Record<SummaryKind, string[]> = {
  meeting: ['title', 'overview', 'decisions', 'actionItems', 'keyTopics'],
  study: ['title', 'overview', 'concepts', 'qna', 'assignments', 'notices'],
  seminar: ['title', 'overview', 'sessions', 'qna', 'takeaways', 'notices'],
  general: ['title', 'overview', 'keyTopics', 'actionItems'],
};

describe('요약 스키마', () => {
  it.each(SUMMARY_KINDS)('%s: Claude용 JSON 스키마와 Gemini 스키마가 같은 계약이다', (kind) => {
    expect(contractOf(summaryJsonSchema(kind))).toEqual(contractOf(summaryGeminiSchema(kind)));
  });

  it.each(SUMMARY_KINDS)('%s: 형식별 필드를 모두 필수로 요구한다', (kind) => {
    const schema = summaryJsonSchema(kind) as { properties: object; required: string[] };
    expect(Object.keys(schema.properties)).toEqual(FIELDS[kind]);
    expect(schema.required).toEqual(FIELDS[kind]);
  });

  it.each(SUMMARY_KINDS)('%s: JSON 스키마의 모든 object가 추가 필드를 막는다', (kind) => {
    const objects = objectNodes(summaryJsonSchema(kind));
    expect(objects.length).toBeGreaterThan(0);
    for (const object of objects) {
      expect(object.additionalProperties).toBe(false);
    }
  });

  it('형식 판정 스키마는 네 형식 중 하나만 받는다', () => {
    expect(CLASSIFY_JSON_SCHEMA).toEqual({
      type: 'object',
      properties: { kind: { type: 'string', enum: [...SUMMARY_KINDS] } },
      required: ['kind'],
      additionalProperties: false,
    });
  });
});

describe('형식별 프롬프트', () => {
  const input = {
    transcript: [
      transcriptSegment({ startMs: 0, endMs: 1000, speaker: '민수', text: '시작합니다' }),
    ],
    chat: [],
    meta: {
      meetingId: 'mtg-1',
      code: 'abc12xyz',
      startedAt: new Date('2026-05-21T10:00:00Z'),
      endedAt: new Date('2026-05-21T10:30:00Z'),
    },
  };

  it('형식을 안 주면 기존 회의 프롬프트 그대로다', () => {
    expect(buildPrompt(input)).toBe(buildPrompt(input, 'meeting'));
  });

  it.each(SUMMARY_KINDS)('%s: 출력 형식에 그 형식의 필드만 적는다', (kind) => {
    const prompt = buildPrompt(input, kind);
    for (const field of FIELDS[kind]) {
      expect(prompt).toContain(`"${field}"`);
    }
    const others = SUMMARY_KINDS.filter((k) => k !== kind).flatMap((k) => FIELDS[k]);
    for (const field of others.filter((f) => !FIELDS[kind].includes(f))) {
      expect(prompt).not.toContain(`"${field}"`);
    }
  });

  it('형식 판정 프롬프트는 네 형식을 모두 설명한다', () => {
    const prompt = buildClassifyPrompt(input);
    for (const kind of SUMMARY_KINDS) {
      expect(prompt).toContain(`"${kind}"`);
    }
    expect(prompt).toContain('시작합니다');
  });

  it('형식 판정 프롬프트는 긴 회의를 앞·중간·끝 발췌로 줄인다', () => {
    const long = Array.from({ length: 400 }, (_, i) =>
      transcriptSegment({
        startMs: i * 60_000,
        endMs: i * 60_000 + 1000,
        speaker: i % 2 === 0 ? '민수' : '지은',
        text: `발화${i} ${'가'.repeat(80)}`,
      }),
    );
    const prompt = buildClassifyPrompt({ ...input, transcript: long });
    expect(prompt.length).toBeLessThan(12_000);
    expect(prompt).toContain('발화0 ');
    expect(prompt).toContain('발화200 ');
    expect(prompt).toContain('발화399 ');
  });
});

describe('형식별 응답 해석', () => {
  const header = { title: '3주차', overview: '격리 수준을 읽었다.' };

  it('스터디 응답을 스터디 요약으로 만들고, 빈 답·빈 담당자는 없는 값으로 본다', () => {
    const summary = parseSummaryResponse(
      {
        ...header,
        concepts: [{ topic: 'MVCC', points: ['스냅샷'] }],
        qna: [{ question: '팬텀 리드는?', answer: '' }],
        assignments: [{ owner: '', task: '다음 장 발제', due: '' }],
        notices: ['다음 주 목요일'],
      },
      'study',
    );
    expect(summary).toEqual({
      kind: 'study',
      ...header,
      concepts: [{ topic: 'MVCC', points: ['스냅샷'] }],
      qna: [{ question: '팬텀 리드는?' }],
      assignments: [{ task: '다음 장 발제' }],
      notices: ['다음 주 목요일'],
    });
  });

  it('세미나 응답의 빈 발표자는 없는 값으로 본다', () => {
    const summary = parseSummaryResponse(
      {
        ...header,
        sessions: [{ title: '하스켈 입문', speaker: '', points: ['순수 함수'] }],
        qna: [],
        takeaways: ['부작용 경계'],
        notices: [],
      },
      'seminar',
    );
    expect(summary).toEqual(
      expect.objectContaining({
        kind: 'seminar',
        sessions: [{ title: '하스켈 입문', points: ['순수 함수'] }],
      }),
    );
  });

  it('일반 응답을 일반 요약으로 만든다', () => {
    expect(
      parseSummaryResponse({ ...header, keyTopics: [], actionItems: [] }, 'general').kind,
    ).toBe('general');
  });

  it('형식 판정 응답은 알려진 형식만 받는다', () => {
    expect(parseSummaryKind({ kind: 'seminar' })).toBe('seminar');
    expect(() => parseSummaryKind({ kind: 'lecture' })).toThrow();
    expect(() => parseSummaryKind(null)).toThrow();
  });
});
