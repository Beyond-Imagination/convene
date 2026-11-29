import { TranscriptSegment } from '@/reports/domain/entries/transcript-segment';
import { SummarizerInput } from '@/reports/domain/ports/summarizer.port';
import {
  generalSummary,
  ReportSummary,
  reportSummary,
  seminarSummary,
  studySummary,
  SUMMARY_KINDS,
  SummaryKind,
} from '@/shared-kernel/domain/value-objects/report-summary';

type JsonSchema = Record<string, unknown>;

const STRING = { type: 'string' };
const STRINGS = { type: 'array', items: STRING };

function object(properties: Record<string, unknown>, required: string[]): JsonSchema {
  return { type: 'object', properties, required, additionalProperties: false };
}

const ACTION_ITEMS = {
  type: 'array',
  items: object({ owner: STRING, task: STRING, due: STRING }, ['task']),
};
const TOPICS = {
  type: 'array',
  items: object({ topic: STRING, points: STRINGS }, ['topic', 'points']),
};
const QNA = { type: 'array', items: object({ question: STRING, answer: STRING }, ['question']) };

function summaryObject(properties: Record<string, unknown>): JsonSchema {
  const all = { title: STRING, overview: STRING, ...properties };
  return object(all, Object.keys(all));
}

/**
 * 형식별 응답 계약(표준 JSON Schema). Claude `output_config.format`이 그대로 받고,
 * Gemini용 스키마는 여기서 변환해 만든다 — 계약은 한 곳에서만 고친다.
 * 필드 순서는 아래 프롬프트 Output format 순서와 같아야 모델이 덜 헷갈린다.
 */
const SUMMARY_JSON_SCHEMAS: Record<SummaryKind, JsonSchema> = {
  meeting: summaryObject({ decisions: STRINGS, actionItems: ACTION_ITEMS, keyTopics: TOPICS }),
  study: summaryObject({ concepts: TOPICS, qna: QNA, assignments: ACTION_ITEMS, notices: STRINGS }),
  seminar: summaryObject({
    sessions: {
      type: 'array',
      items: object({ title: STRING, speaker: STRING, points: STRINGS }, ['title', 'points']),
    },
    qna: QNA,
    takeaways: STRINGS,
    notices: STRINGS,
  }),
  general: summaryObject({ keyTopics: TOPICS, actionItems: ACTION_ITEMS }),
};

export const CLASSIFY_JSON_SCHEMA: JsonSchema = object(
  { kind: { type: 'string', enum: [...SUMMARY_KINDS] } },
  ['kind'],
);

/**
 * `generationConfig.responseSchema`(OpenAPI-subset)로 바꾼다. type은 대문자,
 * `additionalProperties`는 없고, 필드 순서는 `propertyOrdering`으로 따로 적는다.
 */
function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (typeof schema !== 'object' || schema === null) return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'additionalProperties') continue;
    if (key === 'type' && typeof value === 'string') out.type = value.toUpperCase();
    else if (key === 'properties' && typeof value === 'object' && value !== null) {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [name, toGeminiSchema(child)]),
      );
      out.propertyOrdering = Object.keys(value);
    } else out[key] = toGeminiSchema(value);
  }
  if (out.enum !== undefined) out.format = 'enum';
  return out;
}

export function summaryJsonSchema(kind: SummaryKind): JsonSchema {
  return SUMMARY_JSON_SCHEMAS[kind];
}

export function summaryGeminiSchema(kind: SummaryKind): unknown {
  return toGeminiSchema(SUMMARY_JSON_SCHEMAS[kind]);
}

export const CLASSIFY_GEMINI_SCHEMA = toGeminiSchema(CLASSIFY_JSON_SCHEMA);

interface Utterance {
  startMs: number;
  speaker: string;
  text: string;
}

/** 회의 시작 기준 경과 시각. 한 시간이 넘으면 분이 그대로 누적된다(`75:05`). */
function formatOffset(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/**
 * STT가 5~8초 단위로 끊어 놓은 조각을 화자별로 다시 잇는다.
 * 줄마다 반복되던 화자명이 사라지고, 잘린 문장이 온전해져 모델이 읽기도 낫다.
 */
function mergeConsecutive(transcript: ReadonlyArray<TranscriptSegment>): Utterance[] {
  const merged: Utterance[] = [];
  for (const seg of transcript) {
    const speaker = seg.speaker ?? 'unknown';
    const last = merged[merged.length - 1];
    if (last !== undefined && last.speaker === speaker) {
      last.text += ` ${seg.text}`;
      continue;
    }
    merged.push({ startMs: seg.startMs, speaker, text: seg.text });
  }
  return merged;
}

function transcriptLines(transcript: ReadonlyArray<TranscriptSegment>): string[] {
  return mergeConsecutive(transcript).map(
    (u) => `- [${formatOffset(u.startMs)}] ${u.speaker}: ${u.text}`,
  );
}

function chatLines(input: SummarizerInput): string[] {
  const meetingStartMs = input.meta.startedAt.getTime();
  return input.chat.map(
    (c) => `- [${formatOffset(c.sentAt.getTime() - meetingStartMs)}] ${c.nickname}: ${c.text}`,
  );
}

interface KindPrompt {
  readonly role: string;
  readonly goal: string;
  readonly fields: string;
  readonly rules: readonly string[];
  readonly format: readonly string[];
}

const KIND_PROMPTS: Record<SummaryKind, KindPrompt> = {
  meeting: {
    role: 'You are an assistant that produces structured business-meeting minutes.',
    goal: 'Read the meeting inputs below and write a clean, decision-oriented summary.',
    fields: 'title, overview, decisions, actionItems, keyTopics',
    rules: [],
    format: [
      '  "decisions": string[],',
      '  "actionItems": [{ "owner"?: string, "task": string, "due"?: string }],',
      '  "keyTopics": [{ "topic": string, "points": string[] }]',
    ],
  },
  study: {
    role: 'You are an assistant that produces structured study-session notes.',
    goal: 'Read the study-session inputs below and write notes that help participants review what they learned.',
    fields: 'title, overview, concepts, qna, assignments, notices',
    rules: [
      '- concepts: each concept or topic studied, with the key explanations as points.',
      '- qna: questions raised and the answers given. Omit "answer" if the question was left unresolved.',
      '- assignments: tasks to do before the next session (reading, presenting, exercises), with owner/due only when stated.',
      '- notices: logistics and ground rules (next schedule, allowed tools, how to proceed). Never put presented or explained content here.',
    ],
    format: [
      '  "concepts": [{ "topic": string, "points": string[] }],',
      '  "qna": [{ "question": string, "answer"?: string }],',
      '  "assignments": [{ "owner"?: string, "task": string, "due"?: string }],',
      '  "notices": string[]',
    ],
  },
  seminar: {
    role: 'You are an assistant that produces structured seminar notes.',
    goal: 'Read the seminar inputs below and write notes that capture each talk and what attendees should take away.',
    fields: 'title, overview, sessions, qna, takeaways, notices',
    rules: [
      '- sessions: one entry per talk in order, with its title, the speaker only when identifiable, and its key points.',
      '- qna: audience questions and the answers given. Omit "answer" if unresolved.',
      '- takeaways: insights attendees can apply, not a repeat of the session points.',
      '- notices: announcements and logistics (next seminar, materials). Never put talk content here.',
    ],
    format: [
      '  "sessions": [{ "title": string, "speaker"?: string, "points": string[] }],',
      '  "qna": [{ "question": string, "answer"?: string }],',
      '  "takeaways": string[],',
      '  "notices": string[]',
    ],
  },
  general: {
    role: 'You are an assistant that summarizes recorded conversations.',
    goal: 'Read the inputs below and summarize the main content by topic.',
    fields: 'title, overview, keyTopics, actionItems',
    rules: [
      '- keyTopics: the main topics discussed, each with its key points.',
      '- actionItems: only follow-up tasks that were explicitly agreed. Leave empty if none.',
    ],
    format: [
      '  "keyTopics": [{ "topic": string, "points": string[] }],',
      '  "actionItems": [{ "owner"?: string, "task": string, "due"?: string }]',
    ],
  },
};

/**
 * 프롬프트는 회의 메타(코드/시각) + transcript 발화별 라인 + chat 라인을 한 묶음으로 모델에 넘긴다.
 *
 * 지시문/스키마는 모두 영어로 작성하지만 (모델이 영어 지시를 더 안정적으로 따르는 경향),
 * **응답 본문은 모두 한국어로 작성**하라고 명시한다. transcript/chat 원본은 한국어 그대로 들어가며 번역하지 않는다.
 *
 * 발화·채팅 줄에는 회의 시작 기준 mm:ss만 남긴다 — 요약에 필요한 건 순서와 대략의 시점이고,
 * ms 단위 구간은 줄마다 본문만 한 분량을 차지한다.
 */
export function buildPrompt(input: SummarizerInput, kind: SummaryKind = 'meeting'): string {
  const { transcript, chat, meta } = input;
  const prompt = KIND_PROMPTS[kind];
  const lines: string[] = [];
  lines.push(prompt.role);
  lines.push(prompt.goal);
  lines.push(
    `IMPORTANT: Even though these instructions are in English, **all output text (${prompt.fields}) MUST be written in Korean (한국어)**. Do not translate the transcript or chat; treat them as source material and quote/paraphrase them in Korean.`,
  );
  if (prompt.rules.length > 0) {
    lines.push('');
    lines.push('## What to write');
    lines.push(...prompt.rules);
  }
  lines.push('');
  lines.push('## Meeting metadata');
  lines.push(`- code: ${meta.code}`);
  lines.push(`- startedAt: ${meta.startedAt.toISOString()}`);
  lines.push(`- endedAt: ${meta.endedAt.toISOString()}`);
  lines.push('');
  lines.push('## Transcript [mm:ss from start]');
  lines.push(...(transcript.length === 0 ? ['(no utterances)'] : transcriptLines(transcript)));
  lines.push('');
  lines.push('## Chat');
  lines.push(...(chat.length === 0 ? ['(no chat)'] : chatLines(input)));
  lines.push('');
  lines.push('## Output format');
  lines.push(
    'Respond with a single raw JSON object that conforms exactly to the schema below. No code fences, no markdown, no commentary — JSON only.',
  );
  lines.push('{');
  lines.push('  "title": string, // ≤200 chars');
  lines.push('  "overview": string, // ≤1000 chars');
  lines.push(...prompt.format);
  lines.push('}');
  return lines.join('\n');
}

const CLASSIFY_EXCERPT_CHARS = 9_000;

/** 형식 판정에는 회의 전체가 필요 없다. 길면 앞·중간·끝을 고르게 떼어 성격이 바뀌는 회의도 놓치지 않는다. */
function excerpt(lines: string[]): string[] {
  const total = lines.reduce((sum, line) => sum + line.length + 1, 0);
  if (total <= CLASSIFY_EXCERPT_CHARS) return lines;
  const budget = Math.floor(CLASSIFY_EXCERPT_CHARS / 3);
  const take = (from: number): string[] => {
    const out: string[] = [];
    let used = 0;
    for (let i = from; i < lines.length && used + lines[i].length <= budget; i++) {
      out.push(lines[i]);
      used += lines[i].length + 1;
    }
    return out;
  };
  const tail: string[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0 && used + lines[i].length <= budget; i--) {
    tail.unshift(lines[i]);
    used += lines[i].length + 1;
  }
  return [...take(0), '- …', ...take(Math.floor(lines.length / 2)), '- …', ...tail];
}

export function buildClassifyPrompt(input: SummarizerInput): string {
  const lines: string[] = [];
  lines.push('Classify the recorded session below into exactly one kind:');
  lines.push(
    '- "meeting": a team discusses work, makes decisions, or assigns tasks.',
    '- "study": participants learn material together — reading, presenting chapters, solving problems, asking questions to understand concepts.',
    '- "seminar": one or more speakers give talks or presentations to an audience, usually followed by Q&A.',
    '- "general": none of the above fits (casual chat, interview, social talk, and so on).',
  );
  lines.push('Choose the single best fit for the session as a whole. Respond with JSON only.');
  lines.push('');
  lines.push('## Transcript excerpt [mm:ss from start]');
  lines.push(
    ...(input.transcript.length === 0
      ? ['(no utterances)']
      : excerpt(transcriptLines(input.transcript))),
  );
  lines.push('');
  lines.push('## Chat excerpt');
  lines.push(...(input.chat.length === 0 ? ['(no chat)'] : excerpt(chatLines(input))));
  return lines.join('\n');
}

export function parseSummaryKind(raw: unknown): SummaryKind {
  const kind = (raw as { kind?: unknown } | null)?.kind;
  if (typeof kind !== 'string' || !(SUMMARY_KINDS as readonly string[]).includes(kind)) {
    throw new Error(`summary kind response is not one of [${SUMMARY_KINDS.join(', ')}]`);
  }
  return kind as SummaryKind;
}

/**
 * 모델이 돌려준 JSON 객체를 형식별 요약 VO로 바꾼다. 스키마가 강제돼도 어긋난 값은 throw 한다.
 * 어느 모델이든 응답 계약은 위 스키마라 어댑터마다 따로 두지 않는다.
 */
export function parseSummaryResponse(raw: unknown, kind: SummaryKind = 'meeting'): ReportSummary {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('summary response is not an object');
  }
  const r = raw as Record<string, unknown>;
  const header = { title: asString(r.title, 'title'), overview: asString(r.overview, 'overview') };
  switch (kind) {
    case 'meeting':
      return reportSummary({
        ...header,
        decisions: asStringArray(r.decisions, 'decisions'),
        actionItems: asActionItemArray(r.actionItems, 'actionItems'),
        keyTopics: asKeyTopicArray(r.keyTopics, 'keyTopics'),
      });
    case 'study':
      return studySummary({
        ...header,
        concepts: asKeyTopicArray(r.concepts, 'concepts'),
        qna: asQnAArray(r.qna),
        assignments: asActionItemArray(r.assignments, 'assignments'),
        notices: asStringArray(r.notices, 'notices'),
      });
    case 'seminar':
      return seminarSummary({
        ...header,
        sessions: asSessionArray(r.sessions),
        qna: asQnAArray(r.qna),
        takeaways: asStringArray(r.takeaways, 'takeaways'),
        notices: asStringArray(r.notices, 'notices'),
      });
    case 'general':
      return generalSummary({
        ...header,
        keyTopics: asKeyTopicArray(r.keyTopics, 'keyTopics'),
        actionItems: asActionItemArray(r.actionItems, 'actionItems'),
      });
  }
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`summary response field "${field}" is not a string`);
  }
  return value;
}

function asStringArray(value: unknown, field: string): string[] {
  return asObjects(value, field, (v, path) => asString(v, path));
}

/** 모델이 모르는 선택 필드를 생략하지 않고 빈 문자열로 채워 보내는 경우가 있다 — 없는 값으로 본다. */
function asOptionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  const text = asString(value, field);
  return text.trim().length === 0 ? undefined : text;
}

function asObjects<T>(
  value: unknown,
  field: string,
  make: (item: unknown, path: string) => T,
): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`summary response field "${field}" is not an array`);
  }
  return value.map((v, i) => make(v, `${field}[${i}]`));
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error(`summary response field "${path}" is not an object`);
  }
  return value as Record<string, unknown>;
}

/** 선택 필드는 값이 있을 때만 키를 둔다(`{ owner: undefined }`가 아니라 키 자체가 없게). */
function withOptional<T extends object>(base: T, optional: Record<string, string | undefined>): T {
  const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) result[key] = value;
  }
  return result as T;
}

function asActionItemArray(
  value: unknown,
  field: string,
): Array<{ owner?: string; task: string; due?: string }> {
  return asObjects(value, field, (v, path) => {
    const item = asRecord(v, path);
    return withOptional(
      { task: asString(item.task, `${path}.task`) },
      {
        owner: asOptionalString(item.owner, `${path}.owner`),
        due: asOptionalString(item.due, `${path}.due`),
      },
    );
  });
}

function asKeyTopicArray(
  value: unknown,
  field: string,
): Array<{ topic: string; points: string[] }> {
  return asObjects(value, field, (v, path) => {
    const item = asRecord(v, path);
    return {
      topic: asString(item.topic, `${path}.topic`),
      points: asStringArray(item.points, `${path}.points`),
    };
  });
}

function asQnAArray(value: unknown): Array<{ question: string; answer?: string }> {
  return asObjects(value, 'qna', (v, path) => {
    const item = asRecord(v, path);
    return withOptional(
      { question: asString(item.question, `${path}.question`) },
      { answer: asOptionalString(item.answer, `${path}.answer`) },
    );
  });
}

function asSessionArray(
  value: unknown,
): Array<{ title: string; speaker?: string; points: string[] }> {
  return asObjects(value, 'sessions', (v, path) => {
    const item = asRecord(v, path);
    return withOptional(
      {
        title: asString(item.title, `${path}.title`),
        points: asStringArray(item.points, `${path}.points`),
      },
      { speaker: asOptionalString(item.speaker, `${path}.speaker`) },
    );
  });
}
