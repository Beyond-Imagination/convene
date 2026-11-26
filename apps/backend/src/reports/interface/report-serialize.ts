import {
  ReportActionItemWire,
  ReportDetailResponse,
  ReportKeyTopicWire,
  ReportListItem,
  ReportListResponse,
  ReportPipelineWire,
  ReportQnAWire,
  ReportSummaryWire,
} from '@convene/shared-interfaces';

import { MeetingReport } from '@/reports/domain/meeting-report';
import { Page, ReportListCriteria } from '@/reports/domain/value-objects/report-list-query';
import {
  ActionItem,
  KeyTopic,
  QnA,
  ReportSummary,
} from '@/shared-kernel/domain/value-objects/report-summary';

/**
 * 도메인 → wire format 직렬화 helper.
 * 본 helper가 `MeetingReport` Aggregate의 snapshot을 shared-interfaces wire format으로 평면화한다.
 */
export function toReportListItem(report: MeetingReport): ReportListItem {
  const snapshot = report.snapshot();
  return {
    id: snapshot.id,
    code: snapshot.code,
    source: snapshot.source,
    startedAt: snapshot.startedAt.toISOString(),
    endedAt: snapshot.endedAt.toISOString(),
    participantCount: snapshot.participants.length,
    pipeline: {
      sttStatus: snapshot.pipeline.sttStatus,
      summaryStatus: snapshot.pipeline.summaryStatus,
    },
    // 사용자가 지정한 회의 제목 우선, 없으면 LLM 요약 제목.
    title: snapshot.title ?? snapshot.summary?.title ?? null,
    notionSynced: snapshot.pushedToNotion !== null,
  };
}

export function toReportListResponse(
  page: Page<MeetingReport>,
  criteria: ReportListCriteria,
): ReportListResponse {
  return {
    items: page.items.map(toReportListItem),
    page: {
      number: criteria.page,
      size: criteria.size,
      totalItems: page.totalItems,
      totalPages: Math.ceil(page.totalItems / criteria.size),
    },
  };
}

export function toReportDetailResponse(report: MeetingReport): ReportDetailResponse {
  const snapshot = report.snapshot();
  return {
    id: snapshot.id,
    meetingId: snapshot.meetingId,
    code: snapshot.code,
    source: snapshot.source,
    title: snapshot.title ?? snapshot.summary?.title ?? null,
    externalReference:
      snapshot.externalReference.issueId === undefined
        ? {}
        : { issueId: snapshot.externalReference.issueId },
    startedAt: snapshot.startedAt.toISOString(),
    endedAt: snapshot.endedAt.toISOString(),
    participants: snapshot.participants.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      joinedAt: p.joinedAt.toISOString(),
      leftAt: p.leftAt === null ? null : p.leftAt.toISOString(),
    })),
    chat: snapshot.chat.map((c) => ({
      nickname: c.nickname,
      text: c.text,
      sentAt: c.sentAt.toISOString(),
    })),
    transcript: snapshot.transcript.map((t) =>
      t.speaker === undefined
        ? { text: t.text, startMs: t.startMs, endMs: t.endMs }
        : { speaker: t.speaker, text: t.text, startMs: t.startMs, endMs: t.endMs },
    ),
    summary: snapshot.summary === null ? null : toSummaryWire(snapshot.summary),
    pipeline: toPipelineWire(snapshot.pipeline),
    pushedToNotion:
      snapshot.pushedToNotion === null
        ? null
        : {
            pageId: snapshot.pushedToNotion.pageId,
            at: snapshot.pushedToNotion.at.toISOString(),
          },
  };
}

function actionItemWire(a: ActionItem): ReportActionItemWire {
  return a.owner === undefined && a.due === undefined ? { task: a.task } : { ...a };
}

function topicWire(k: KeyTopic): ReportKeyTopicWire {
  return { topic: k.topic, points: [...k.points] };
}

function qnaWire(q: QnA): ReportQnAWire {
  return { ...q };
}

function toSummaryWire(summary: ReportSummary): ReportSummaryWire {
  const header = { title: summary.title, overview: summary.overview };
  switch (summary.kind) {
    case 'meeting':
      return {
        kind: 'meeting',
        ...header,
        decisions: [...summary.decisions],
        actionItems: summary.actionItems.map(actionItemWire),
        keyTopics: summary.keyTopics.map(topicWire),
      };
    case 'study':
      return {
        kind: 'study',
        ...header,
        concepts: summary.concepts.map(topicWire),
        qna: summary.qna.map(qnaWire),
        assignments: summary.assignments.map(actionItemWire),
        notices: [...summary.notices],
      };
    case 'seminar':
      return {
        kind: 'seminar',
        ...header,
        sessions: summary.sessions.map((s) => ({ ...s, points: [...s.points] })),
        qna: summary.qna.map(qnaWire),
        takeaways: [...summary.takeaways],
        notices: [...summary.notices],
      };
    case 'general':
      return {
        kind: 'general',
        ...header,
        keyTopics: summary.keyTopics.map(topicWire),
        actionItems: summary.actionItems.map(actionItemWire),
      };
  }
}

function toPipelineWire(p: MeetingReport['pipeline']): ReportPipelineWire {
  return {
    sttStatus: p.sttStatus,
    summaryStatus: p.summaryStatus,
    failures: p.failures.map((f) => ({
      stage: f.stage,
      error: f.error,
      at: f.at.toISOString(),
    })),
  };
}
