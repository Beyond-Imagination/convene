import { TranscriptSegment } from '@/reports/domain/entries/transcript-segment';
import { SummarizerInput } from '@/reports/domain/ports/summarizer.port';
import { ReportSummary, reportSummary } from '@/shared-kernel/domain/value-objects/report-summary';

/**
 * `generationConfig.responseSchema` (OpenAPI-subset — type은 대문자 enum: OBJECT/STRING/ARRAY).
 *
 * 모델단에서 5필드 JSON 구조를 강제해 candidates 텍스트가 항상 계약에 맞는 객체로 오게 한다 →
 * 어댑터의 asString/asStringArray throw 빈도를 낮춘다(요약 실패 감소).
 * `propertyOrdering`은 아래 buildPrompt의 Output format 필드 순서와 동일하게 둬 모델 혼동을 줄인다.
 * 그래서 이 둘은 항상 같이 고쳐야 하며 같은 파일에 둔다.
 */
export const SUMMARY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    overview: { type: 'STRING' },
    decisions: { type: 'ARRAY', items: { type: 'STRING' } },
    actionItems: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          owner: { type: 'STRING' },
          task: { type: 'STRING' },
          due: { type: 'STRING' },
        },
        required: ['task'],
        propertyOrdering: ['owner', 'task', 'due'],
      },
    },
    keyTopics: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          topic: { type: 'STRING' },
          points: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['topic', 'points'],
        propertyOrdering: ['topic', 'points'],
      },
    },
  },
  required: ['title', 'overview', 'decisions', 'actionItems', 'keyTopics'],
  propertyOrdering: ['title', 'overview', 'decisions', 'actionItems', 'keyTopics'],
} as const;

/** 위 스키마와 같은 계약의 표준 JSON Schema(Claude `output_config.format`용). object마다 추가 필드를 막아야 받아준다. */
export const SUMMARY_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    overview: { type: 'string' },
    decisions: { type: 'array', items: { type: 'string' } },
    actionItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          owner: { type: 'string' },
          task: { type: 'string' },
          due: { type: 'string' },
        },
        required: ['task'],
        additionalProperties: false,
      },
    },
    keyTopics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          points: { type: 'array', items: { type: 'string' } },
        },
        required: ['topic', 'points'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'overview', 'decisions', 'actionItems', 'keyTopics'],
  additionalProperties: false,
};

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

/**
 * 프롬프트는 회의 메타(코드/시각) + transcript 발화별 라인 + chat 라인을 한 묶음으로 모델에 넘긴다.
 *
 * 지시문/스키마는 모두 영어로 작성하지만 (모델이 영어 지시를 더 안정적으로 따르는 경향),
 * **응답 본문(title/overview/decisions/actionItems/keyTopics)은 모두 한국어로 작성**하라고 명시한다.
 * transcript/chat 원본은 한국어 그대로 들어가며 번역하지 않는다.
 *
 * JSON 형식 강제는 `generationConfig.responseMimeType`으로도 한 번 더 보강.
 *
 * 발화·채팅 줄에는 회의 시작 기준 mm:ss만 남긴다 — 요약에 필요한 건 순서와 대략의 시점이고,
 * ms 단위 구간은 줄마다 본문만 한 분량을 차지한다.
 */
export function buildPrompt(input: SummarizerInput): string {
  const { transcript, chat, meta } = input;
  const meetingStartMs = meta.startedAt.getTime();
  const lines: string[] = [];
  lines.push('You are an assistant that produces structured business-meeting minutes.');
  lines.push('Read the meeting inputs below and write a clean, decision-oriented summary.');
  lines.push(
    'IMPORTANT: Even though these instructions are in English, **all output text (title, overview, decisions, actionItems, keyTopics) MUST be written in Korean (한국어)**. Do not translate the transcript or chat; treat them as source material and quote/paraphrase them in Korean.',
  );
  lines.push('');
  lines.push('## Meeting metadata');
  lines.push(`- code: ${meta.code}`);
  lines.push(`- startedAt: ${meta.startedAt.toISOString()}`);
  lines.push(`- endedAt: ${meta.endedAt.toISOString()}`);
  lines.push('');
  lines.push('## Transcript [mm:ss from start]');
  if (transcript.length === 0) {
    lines.push('(no utterances)');
  } else {
    for (const utterance of mergeConsecutive(transcript)) {
      lines.push(`- [${formatOffset(utterance.startMs)}] ${utterance.speaker}: ${utterance.text}`);
    }
  }
  lines.push('');
  lines.push('## Chat');
  if (chat.length === 0) {
    lines.push('(no chat)');
  } else {
    for (const c of chat) {
      lines.push(
        `- [${formatOffset(c.sentAt.getTime() - meetingStartMs)}] ${c.nickname}: ${c.text}`,
      );
    }
  }
  lines.push('');
  lines.push('## Output format');
  lines.push(
    'Respond with a single raw JSON object that conforms exactly to the schema below. No code fences, no markdown, no commentary — JSON only.',
  );
  lines.push('{');
  lines.push('  "title": string, // ≤200 chars');
  lines.push('  "overview": string, // ≤1000 chars');
  lines.push('  "decisions": string[],');
  lines.push('  "actionItems": [{ "owner"?: string, "task": string, "due"?: string }],');
  lines.push('  "keyTopics": [{ "topic": string, "points": string[] }]');
  lines.push('}');
  return lines.join('\n');
}

/**
 * 모델이 돌려준 JSON 객체를 요약 VO로 바꾼다. 스키마가 강제돼도 어긋난 값은 throw 한다.
 * 어느 모델이든 응답 계약은 위 스키마 하나라 어댑터마다 따로 두지 않는다.
 */
export function parseSummaryResponse(raw: unknown): ReportSummary {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('summary response is not an object');
  }
  const parsed = raw as {
    title?: unknown;
    overview?: unknown;
    decisions?: unknown;
    actionItems?: unknown;
    keyTopics?: unknown;
  };
  return reportSummary({
    title: asString(parsed.title, 'title'),
    overview: asString(parsed.overview, 'overview'),
    decisions: asStringArray(parsed.decisions, 'decisions'),
    actionItems: asActionItemArray(parsed.actionItems),
    keyTopics: asKeyTopicArray(parsed.keyTopics),
  });
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`summary response field "${field}" is not a string`);
  }
  return value;
}

function asStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`summary response field "${field}" is not an array`);
  }
  return value.map((v, i) => {
    if (typeof v !== 'string') {
      throw new Error(`summary response field "${field}[${i}]" is not a string`);
    }
    return v;
  });
}

/** 모델이 모르는 선택 필드를 생략하지 않고 빈 문자열로 채워 보내는 경우가 있다 — 없는 값으로 본다. */
function asOptionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new Error(`summary response field "${field}" is not a string`);
  }
  return value.trim().length === 0 ? undefined : value;
}

function asActionItemArray(value: unknown): Array<{ owner?: string; task: string; due?: string }> {
  if (!Array.isArray(value)) {
    throw new Error('summary response field "actionItems" is not an array');
  }
  return value.map((v, i) => {
    if (typeof v !== 'object' || v === null) {
      throw new Error(`summary response field "actionItems[${i}]" is not an object`);
    }
    const item = v as { owner?: unknown; task?: unknown; due?: unknown };
    if (typeof item.task !== 'string') {
      throw new Error(`summary response field "actionItems[${i}].task" is not a string`);
    }
    const result: { owner?: string; task: string; due?: string } = { task: item.task };
    const owner = asOptionalString(item.owner, `actionItems[${i}].owner`);
    if (owner !== undefined) result.owner = owner;
    const due = asOptionalString(item.due, `actionItems[${i}].due`);
    if (due !== undefined) result.due = due;
    return result;
  });
}

function asKeyTopicArray(value: unknown): Array<{ topic: string; points: string[] }> {
  if (!Array.isArray(value)) {
    throw new Error('summary response field "keyTopics" is not an array');
  }
  return value.map((v, i) => {
    if (typeof v !== 'object' || v === null) {
      throw new Error(`summary response field "keyTopics[${i}]" is not an object`);
    }
    const item = v as { topic?: unknown; points?: unknown };
    if (typeof item.topic !== 'string') {
      throw new Error(`summary response field "keyTopics[${i}].topic" is not a string`);
    }
    const points = asStringArray(item.points, `keyTopics[${i}].points`);
    return { topic: item.topic, points };
  });
}
