/**
 * 회의 결과로 도출된 액션 아이템 한 건. LLM 요약 산출물의 일부.
 *
 * owner·due는 모델이 추출 못 하면 비어 있다.
 * due는 ISO 8601 또는 모델이 그대로 뱉는 자연어("이번 주 금요일" 등)일 수 있으므로 본 VO에서는 길이만 검증하고 포맷은 그대로 보존한다.
 */
export interface ActionItem {
  readonly owner?: string;
  readonly task: string;
  readonly due?: string;
}

const TASK_MAX = 500;
const OWNER_MAX = 50;
const DUE_MAX = 100;

export function actionItem(input: { owner?: string; task: string; due?: string }): ActionItem {
  const task = input.task.trim();
  if (task.length === 0 || task.length > TASK_MAX) {
    throw new Error(`ActionItem.task must be 1~${TASK_MAX} chars after trim`);
  }
  const result: { owner?: string; task: string; due?: string } = { task };
  if (input.owner !== undefined) {
    const owner = input.owner.trim();
    if (owner.length === 0 || owner.length > OWNER_MAX) {
      throw new Error(`ActionItem.owner must be 1~${OWNER_MAX} chars after trim`);
    }
    result.owner = owner;
  }
  if (input.due !== undefined) {
    const due = input.due.trim();
    if (due.length === 0 || due.length > DUE_MAX) {
      throw new Error(`ActionItem.due must be 1~${DUE_MAX} chars after trim`);
    }
    result.due = due;
  }
  return result;
}

/**
 * 회의 중 다뤄진 핵심 주제 한 건과 그 안의 핵심 포인트들. LLM 요약 산출물.
 */
export interface KeyTopic {
  readonly topic: string;
  readonly points: ReadonlyArray<string>;
}

const TOPIC_MAX = 200;
const POINT_MAX = 500;
const POINTS_MAX_COUNT = 20;

export function keyTopic(input: { topic: string; points: string[] }): KeyTopic {
  const topic = input.topic.trim();
  if (topic.length === 0 || topic.length > TOPIC_MAX) {
    throw new Error(`KeyTopic.topic must be 1~${TOPIC_MAX} chars after trim`);
  }
  if (input.points.length === 0 || input.points.length > POINTS_MAX_COUNT) {
    throw new Error(`KeyTopic.points must contain 1~${POINTS_MAX_COUNT} items`);
  }
  const points = input.points.map((p, i) => {
    const trimmed = p.trim();
    if (trimmed.length === 0 || trimmed.length > POINT_MAX) {
      throw new Error(`KeyTopic.points[${i}] must be 1~${POINT_MAX} chars after trim`);
    }
    return trimmed;
  });
  return { topic, points };
}

/** 스터디·세미나에서 나온 질문 한 건. 답이 없었으면 answer가 비어 있다(미해결). */
export interface QnA {
  readonly question: string;
  readonly answer?: string;
}

const QUESTION_MAX = 500;
const ANSWER_MAX = 1000;

export function qna(input: { question: string; answer?: string }): QnA {
  const question = input.question.trim();
  if (question.length === 0 || question.length > QUESTION_MAX) {
    throw new Error(`QnA.question must be 1~${QUESTION_MAX} chars after trim`);
  }
  if (input.answer === undefined) return { question };
  const answer = input.answer.trim();
  if (answer.length === 0 || answer.length > ANSWER_MAX) {
    throw new Error(`QnA.answer must be 1~${ANSWER_MAX} chars after trim`);
  }
  return { question, answer };
}

/** 세미나 발표 한 건. 발표자는 모델이 모르면 비어 있다. */
export interface SeminarSession {
  readonly title: string;
  readonly speaker?: string;
  readonly points: ReadonlyArray<string>;
}

const SPEAKER_MAX = 50;

export function seminarSession(input: {
  title: string;
  speaker?: string;
  points: string[];
}): SeminarSession {
  const { topic: title, points } = keyTopic({ topic: input.title, points: input.points });
  if (input.speaker === undefined) return { title, points };
  const speaker = input.speaker.trim();
  if (speaker.length === 0 || speaker.length > SPEAKER_MAX) {
    throw new Error(`SeminarSession.speaker must be 1~${SPEAKER_MAX} chars after trim`);
  }
  return { title, speaker, points };
}

export const SUMMARY_KINDS = ['meeting', 'study', 'seminar', 'general'] as const;
export type SummaryKind = (typeof SUMMARY_KINDS)[number];

interface SummaryHeader {
  readonly title: string;
  readonly overview: string;
}

/** 회의: 의사결정·액션·핵심 토픽. kind가 생기기 전 저장된 요약도 모두 이 형식이다. */
export interface MeetingSummary extends SummaryHeader {
  readonly kind: 'meeting';
  readonly decisions: ReadonlyArray<string>;
  readonly actionItems: ReadonlyArray<ActionItem>;
  readonly keyTopics: ReadonlyArray<KeyTopic>;
}

/** 스터디: 개념별 학습 내용·질문과 답·과제·안내(진행 규칙 등 결정과 구분되는 운영 사항). */
export interface StudySummary extends SummaryHeader {
  readonly kind: 'study';
  readonly concepts: ReadonlyArray<KeyTopic>;
  readonly qna: ReadonlyArray<QnA>;
  readonly assignments: ReadonlyArray<ActionItem>;
  readonly notices: ReadonlyArray<string>;
}

export interface SeminarSummary extends SummaryHeader {
  readonly kind: 'seminar';
  readonly sessions: ReadonlyArray<SeminarSession>;
  readonly qna: ReadonlyArray<QnA>;
  readonly takeaways: ReadonlyArray<string>;
  readonly notices: ReadonlyArray<string>;
}

/** 자동 판정에서 세 형식 어디에도 맞지 않을 때. */
export interface GeneralSummary extends SummaryHeader {
  readonly kind: 'general';
  readonly keyTopics: ReadonlyArray<KeyTopic>;
  readonly actionItems: ReadonlyArray<ActionItem>;
}

/** 회의 종료 후 LLM이 산출하는 정제된 요약. 형식은 회의 유형(또는 모델 판정)에 따라 갈린다. */
export type ReportSummary = MeetingSummary | StudySummary | SeminarSummary | GeneralSummary;

const TITLE_MAX = 200;
const OVERVIEW_MAX = 1000;
const LINE_MAX = 500;
const LIST_MAX_COUNT = 50;
const KEY_TOPICS_MAX_COUNT = 20;

function header(input: { title: string; overview: string }): SummaryHeader {
  const title = input.title.trim();
  if (title.length === 0 || title.length > TITLE_MAX) {
    throw new Error(`ReportSummary.title must be 1~${TITLE_MAX} chars after trim`);
  }
  const overview = input.overview.trim();
  if (overview.length === 0 || overview.length > OVERVIEW_MAX) {
    throw new Error(`ReportSummary.overview must be 1~${OVERVIEW_MAX} chars after trim`);
  }
  return { title, overview };
}

function list<I, O>(
  items: I[],
  field: string,
  max: number,
  make: (item: I, index: number) => O,
): O[] {
  if (items.length > max) {
    throw new Error(`ReportSummary.${field} must contain at most ${max} items`);
  }
  return items.map((item, index) => make(item, index));
}

function lines(items: string[], field: string): string[] {
  return list(items, field, LIST_MAX_COUNT, (line, i) => {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.length > LINE_MAX) {
      throw new Error(`ReportSummary.${field}[${i}] must be 1~${LINE_MAX} chars after trim`);
    }
    return trimmed;
  });
}

type ActionItemInput = { owner?: string; task: string; due?: string };
type KeyTopicInput = { topic: string; points: string[] };
type QnAInput = { question: string; answer?: string };

export function reportSummary(input: {
  title: string;
  overview: string;
  decisions: string[];
  actionItems: ActionItemInput[];
  keyTopics: KeyTopicInput[];
}): MeetingSummary {
  return {
    kind: 'meeting',
    ...header(input),
    decisions: lines(input.decisions, 'decisions'),
    actionItems: list(input.actionItems, 'actionItems', LIST_MAX_COUNT, actionItem),
    keyTopics: list(input.keyTopics, 'keyTopics', KEY_TOPICS_MAX_COUNT, keyTopic),
  };
}

export function studySummary(input: {
  title: string;
  overview: string;
  concepts: KeyTopicInput[];
  qna: QnAInput[];
  assignments: ActionItemInput[];
  notices: string[];
}): StudySummary {
  return {
    kind: 'study',
    ...header(input),
    concepts: list(input.concepts, 'concepts', KEY_TOPICS_MAX_COUNT, keyTopic),
    qna: list(input.qna, 'qna', LIST_MAX_COUNT, qna),
    assignments: list(input.assignments, 'assignments', LIST_MAX_COUNT, actionItem),
    notices: lines(input.notices, 'notices'),
  };
}

export function seminarSummary(input: {
  title: string;
  overview: string;
  sessions: Array<{ title: string; speaker?: string; points: string[] }>;
  qna: QnAInput[];
  takeaways: string[];
  notices: string[];
}): SeminarSummary {
  return {
    kind: 'seminar',
    ...header(input),
    sessions: list(input.sessions, 'sessions', KEY_TOPICS_MAX_COUNT, seminarSession),
    qna: list(input.qna, 'qna', LIST_MAX_COUNT, qna),
    takeaways: lines(input.takeaways, 'takeaways'),
    notices: lines(input.notices, 'notices'),
  };
}

export function generalSummary(input: {
  title: string;
  overview: string;
  keyTopics: KeyTopicInput[];
  actionItems: ActionItemInput[];
}): GeneralSummary {
  return {
    kind: 'general',
    ...header(input),
    keyTopics: list(input.keyTopics, 'keyTopics', KEY_TOPICS_MAX_COUNT, keyTopic),
    actionItems: list(input.actionItems, 'actionItems', LIST_MAX_COUNT, actionItem),
  };
}

/** 저장소에서 읽은 요약에 형식을 붙인다. 검증은 생성 때 끝났으므로 다시 하지 않는다. */
export function restoreReportSummary(stored: object): ReportSummary {
  return ('kind' in stored ? stored : { ...stored, kind: 'meeting' }) as ReportSummary;
}
