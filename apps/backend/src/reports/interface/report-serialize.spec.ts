import { participantEntry } from '@/reports/domain/entries/participant-entry';
import { transcriptSegment } from '@/reports/domain/entries/transcript-segment';
import { MeetingReport } from '@/reports/domain/meeting-report';
import { notionPushResult } from '@/reports/domain/value-objects/notion-push-result';
import { reportListCriteria } from '@/reports/domain/value-objects/report-list-query';
import { chatEntry } from '@/shared-kernel/domain/value-objects/chat-entry';
import {
  externalReference,
  NO_EXTERNAL_REFERENCE,
} from '@/shared-kernel/domain/value-objects/external-reference';
import { reportSummary, studySummary } from '@/shared-kernel/domain/value-objects/report-summary';

import { toReportDetailResponse, toReportListItem, toReportListResponse } from './report-serialize';

const startedAt = new Date('2026-01-01T00:00:00Z');
const tJoin = new Date('2026-01-01T00:01:00Z');
const endedAt = new Date('2026-01-01T00:30:00Z');

const makeDraft = () =>
  MeetingReport.fromEndedMeeting({
    id: 'r1',
    meetingId: 'mtg-1',
    code: 'abc12xyz',
    source: 'web',
    meetingType: 'general',
    externalReference: NO_EXTERNAL_REFERENCE,
    startedAt,
    endedAt,
    participants: [
      participantEntry({ id: 'p1', nickname: '준', joinedAt: tJoin, leftAt: endedAt }),
      participantEntry({ id: 'p2', nickname: '아', joinedAt: tJoin, leftAt: null }),
    ],
    chat: [chatEntry({ nickname: '준', text: '안녕', sentAt: tJoin })],
  });

describe('toReportListItem', () => {
  it('도메인 Aggregate를 ReportListItem wire format으로 평면화한다', () => {
    const report = makeDraft();
    const item = toReportListItem(report);
    expect(item).toEqual({
      id: 'r1',
      code: 'abc12xyz',
      source: 'web',
      startedAt: '2026-01-01T00:00:00.000Z',
      endedAt: '2026-01-01T00:30:00.000Z',
      participantCount: 2,
      pipeline: { sttStatus: 'pending', summaryStatus: 'pending' },
      title: null,
      notionSynced: false,
    });
  });

  it('스터디 요약은 kind와 스터디 필드로 직렬화한다', () => {
    const report = makeDraft();
    report.applyTranscript([transcriptSegment({ text: '안녕', startMs: 0, endMs: 1500 })]);
    report.applySummary(
      studySummary({
        title: '3주차',
        overview: '격리 수준',
        concepts: [{ topic: 'MVCC', points: ['스냅샷'] }],
        qna: [{ question: '팬텀 리드는?' }],
        assignments: [{ task: '다음 장 발제', owner: '민수' }],
        notices: ['다음 주 목요일'],
      }),
    );
    expect(toReportDetailResponse(report).summary).toEqual({
      kind: 'study',
      title: '3주차',
      overview: '격리 수준',
      concepts: [{ topic: 'MVCC', points: ['스냅샷'] }],
      qna: [{ question: '팬텀 리드는?' }],
      assignments: [{ owner: '민수', task: '다음 장 발제' }],
      notices: ['다음 주 목요일'],
    });
  });

  it('NotionPushResult가 부착되면 notionSynced가 true가 된다', () => {
    const report = makeDraft();
    report.applyTranscript([]);
    report.applySummary(
      reportSummary({
        title: '회의 요약',
        overview: '핵심',
        decisions: [],
        actionItems: [],
        keyTopics: [],
      }),
    );
    report.attachNotionPushResult(
      notionPushResult({ pageId: 'PG-1', at: new Date('2026-01-01T01:00:00Z') }),
    );
    expect(toReportListItem(report).notionSynced).toBe(true);
  });

  it('요약이 적용되면 ReportListItem.title은 summary.title을 노출한다', () => {
    const report = makeDraft();
    report.applyTranscript([transcriptSegment({ text: '안녕', startMs: 0, endMs: 1000 })]);
    report.applySummary(
      reportSummary({
        title: '회의 요약',
        overview: '핵심',
        decisions: [],
        actionItems: [],
        keyTopics: [],
      }),
    );
    expect(toReportListItem(report).title).toBe('회의 요약');
    expect(toReportListItem(report).pipeline).toEqual({
      sttStatus: 'done',
      summaryStatus: 'done',
    });
  });
});

describe('toReportDetailResponse', () => {
  it('draft 상태(transcript/summary 미적용)에서 ReportDetailResponse를 만든다', () => {
    const report = makeDraft();
    const detail = toReportDetailResponse(report);
    expect(detail.id).toBe('r1');
    expect(detail.meetingId).toBe('mtg-1');
    expect(detail.code).toBe('abc12xyz');
    expect(detail.externalReference).toEqual({});
    expect(detail.startedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(detail.endedAt).toBe('2026-01-01T00:30:00.000Z');
    expect(detail.participants).toEqual([
      {
        id: 'p1',
        nickname: '준',
        joinedAt: '2026-01-01T00:01:00.000Z',
        leftAt: '2026-01-01T00:30:00.000Z',
      },
      { id: 'p2', nickname: '아', joinedAt: '2026-01-01T00:01:00.000Z', leftAt: null },
    ]);
    expect(detail.chat).toEqual([
      { nickname: '준', text: '안녕', sentAt: '2026-01-01T00:01:00.000Z' },
    ]);
    expect(detail.transcript).toEqual([]);
    expect(detail.summary).toBeNull();
    expect(detail.pipeline).toEqual({
      sttStatus: 'pending',
      summaryStatus: 'pending',
      failures: [],
    });
    expect(detail.pushedToNotion).toBeNull();
  });

  it('externalReference.issueId가 있으면 그대로 직렬화한다', () => {
    const report = MeetingReport.fromEndedMeeting({
      id: 'r2',
      meetingId: 'mtg-2',
      code: 'xyz99aaa',
      source: 'notion-issue',
      meetingType: 'retrospective',
      externalReference: externalReference({ issueId: 'NTN-7' }),
      startedAt,
      endedAt,
      participants: [],
      chat: [],
    });
    const detail = toReportDetailResponse(report);
    expect(detail.source).toBe('notion-issue');
    expect(detail.externalReference).toEqual({ issueId: 'NTN-7' });
  });

  it('파이프라인이 finalize되면 summary/transcript/failures를 wire format으로 직렬화한다', () => {
    const report = makeDraft();
    report.applyTranscript([
      transcriptSegment({ speaker: '준', text: '안녕', startMs: 0, endMs: 1500 }),
    ]);
    report.applySummary(
      reportSummary({
        title: '회의 요약',
        overview: '한 줄',
        decisions: ['결정 1'],
        actionItems: [{ task: '문서', owner: '준' }],
        keyTopics: [{ topic: 'DDD', points: ['Aggregate'] }],
      }),
    );
    const detail = toReportDetailResponse(report);
    expect(detail.transcript).toEqual([{ speaker: '준', text: '안녕', startMs: 0, endMs: 1500 }]);
    expect(detail.summary).toEqual({
      kind: 'meeting',
      title: '회의 요약',
      overview: '한 줄',
      decisions: ['결정 1'],
      actionItems: [{ owner: '준', task: '문서' }],
      keyTopics: [{ topic: 'DDD', points: ['Aggregate'] }],
    });
    expect(detail.pipeline).toEqual({
      sttStatus: 'done',
      summaryStatus: 'done',
      failures: [],
    });
  });

  it('NotionPushResult가 부착되면 pushedToNotion이 wire format으로 노출된다', () => {
    const report = makeDraft();
    report.markTranscriptionFailed('skip', endedAt);
    report.markSummaryFailed('skip', endedAt);
    const pushedAt = new Date('2026-01-01T00:35:00Z');
    report.attachNotionPushResult(notionPushResult({ pageId: 'PG-1', at: pushedAt }));
    const detail = toReportDetailResponse(report);
    expect(detail.pushedToNotion).toEqual({
      pageId: 'PG-1',
      at: '2026-01-01T00:35:00.000Z',
    });
    expect(detail.pipeline.failures).toHaveLength(2);
    expect(detail.pipeline.failures[0]).toEqual({
      stage: 'stt',
      error: 'skip',
      at: '2026-01-01T00:30:00.000Z',
    });
  });
});

describe('toReportListResponse', () => {
  const criteria = (page: number, size: number) =>
    reportListCriteria({ page, size, sort: 'latest' });

  it('items를 직렬화하고 페이지 메타를 criteria + 전체 개수로 구성한다', () => {
    const response = toReportListResponse(
      { items: [makeDraft()], totalItems: 43 },
      criteria(2, 20),
    );
    expect(response.items).toHaveLength(1);
    expect(response.items[0].id).toBe('r1');
    expect(response.page).toEqual({ number: 2, size: 20, totalItems: 43, totalPages: 3 });
  });

  it('마지막 페이지가 딱 나누어떨어지면 totalPages는 그대로다', () => {
    expect(
      toReportListResponse({ items: [], totalItems: 40 }, criteria(1, 20)).page.totalPages,
    ).toBe(2);
  });

  it('결과가 없으면 totalPages는 0이다', () => {
    const response = toReportListResponse({ items: [], totalItems: 0 }, criteria(1, 20));
    expect(response.items).toEqual([]);
    expect(response.page.totalPages).toBe(0);
  });
});
