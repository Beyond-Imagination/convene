jest.mock('node:crypto', () => ({
  ...jest.requireActual<typeof import('node:crypto')>('node:crypto'),
  randomUUID: () => 'rep_0001',
}));

import { REPORT_EVENTS } from '@convene/shared-interfaces';

import { participantEntry } from '@/reports/domain/entries/participant-entry';
import { transcriptSegment } from '@/reports/domain/entries/transcript-segment';
import {
  Page,
  ReportListCriteria,
  reportListCriteria,
} from '@/reports/domain/value-objects/report-list-query';
import { chatEntry } from '@/shared-kernel/domain/value-objects/chat-entry';
import {
  externalReference,
  NO_EXTERNAL_REFERENCE,
} from '@/shared-kernel/domain/value-objects/external-reference';
import { MeetingType } from '@/shared-kernel/domain/value-objects/meeting-type';
import {
  ReportSummary,
  reportSummary,
  SummaryKind,
} from '@/shared-kernel/domain/value-objects/report-summary';
import { NestEventBusDomainEventPublisher } from '@/shared-kernel/infrastructure/nest-event-bus.publisher';
import { noopLogger } from '@/shared-kernel/testing/noop-logger';

import { MeetingReport } from '../domain/meeting-report';
import { ReportNotFoundError, ReportNotResummarizableError } from './report.errors';
import { ReportFinalizationService } from './report-finalization.service';

interface CapturedEvent {
  name: string;
  payload: unknown;
}

const makeEventPublisher = () => {
  const events: CapturedEvent[] = [];
  return {
    events,
    publisher: {
      publish: async (name: string, payload: unknown): Promise<void> => {
        events.push({ name, payload });
      },
    } satisfies Pick<
      NestEventBusDomainEventPublisher,
      'publish'
    > as NestEventBusDomainEventPublisher,
  };
};

const noopSummarizer = () => ({
  classify: jest.fn(),
  summarize: jest.fn(),
});

describe('ReportFinalizationService.createDraft', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');
  const generatedId = 'rep_0001';

  const makeService = () => {
    const saved: MeetingReport[] = [];
    const { events, publisher } = makeEventPublisher();
    const summarizer = noopSummarizer();
    const service = new ReportFinalizationService(
      {
        save: async (r) => {
          saved.push(r);
        },
        findById: async () => null,
        findByMeetingId: async () => null,
        findPage: async () => ({ items: [], totalItems: 0 }),
      },
      summarizer,
      { now: () => endedAt },
      publisher,
      noopLogger(),
    );
    return { service, saved, events, summarizer };
  };

  const validCommand = () => ({
    meetingId: 'mtg_001',
    code: 'abc12xyz',
    source: 'web' as const,
    meetingType: 'general' as const,
    externalReference: NO_EXTERNAL_REFERENCE,
    startedAt,
    endedAt,
    participants: [
      participantEntry({
        id: 'p1',
        nickname: '준',
        joinedAt: startedAt,
        leftAt: endedAt,
      }),
    ],
    chat: [chatEntry({ nickname: '준', text: '안녕', sentAt: startedAt })],
  });

  it('새로 발급한 id로 MeetingReport draft를 생성한다', async () => {
    const { service } = makeService();
    const report = await service.createDraft(validCommand());
    expect(report.id).toBe(generatedId);
    expect(report.meetingId).toBe('mtg_001');
    expect(report.code).toBe('abc12xyz');
  });

  it('Repository.save에 생성된 MeetingReport 인스턴스를 그대로 전달한다', async () => {
    const { service, saved } = makeService();
    const report = await service.createDraft(validCommand());
    expect(saved).toHaveLength(1);
    expect(saved[0]).toBe(report);
  });

  it('draft 시점의 pipeline은 두 stage 모두 pending이다', async () => {
    const { service } = makeService();
    const report = await service.createDraft(validCommand());
    expect(report.pipeline.sttStatus).toBe('pending');
    expect(report.pipeline.summaryStatus).toBe('pending');
    expect(report.transcript).toEqual([]);
    expect(report.summary).toBeNull();
  });

  it('participants와 chat 입력을 그대로 Aggregate에 이관한다', async () => {
    const { service } = makeService();
    const cmd = validCommand();
    const report = await service.createDraft(cmd);
    expect(report.participants).toEqual(cmd.participants);
    expect(report.chat).toEqual(cmd.chat);
  });

  it('externalReference와 source는 v2 확장 지점이므로 입력 그대로 보존한다', async () => {
    const { service } = makeService();
    const cmd = {
      ...validCommand(),
      source: 'notion-issue' as const,
      externalReference: externalReference({ issueId: 'NTN-7' }),
    };
    const report = await service.createDraft(cmd);
    expect(report.source).toBe('notion-issue');
    expect(report.externalReference).toEqual({ issueId: 'NTN-7' });
  });

  it('draft 저장 후 report.transcription.requested 이벤트를 participantNames와 함께 발행한다', async () => {
    const { service, events } = makeService();
    await service.createDraft(validCommand());
    expect(events).toEqual([
      {
        name: REPORT_EVENTS.TRANSCRIPTION_REQUESTED,
        payload: {
          reportId: generatedId,
          meetingId: 'mtg_001',
          code: 'abc12xyz',
          meetingStartedAtMs: startedAt.getTime(),
          // STT speaker를 nickname으로 채우도록 participantId→nickname 매핑 전달.
          participantNames: { p1: '준' },
        },
      },
    ]);
  });

  it('Summarizer 포트는 draft 단계에서 호출하지 않는다', async () => {
    const { service, summarizer } = makeService();
    await service.createDraft(validCommand());
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });
});

describe('ReportFinalizationService.completeTranscription', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');
  const failedAt = new Date('2026-01-01T00:31:00Z');
  const reportId = 'rep_done';
  const chat = [chatEntry({ nickname: '준', text: '회의 시작', sentAt: startedAt })];
  const transcript = [transcriptSegment({ text: '안녕하세요', startMs: 0, endMs: 1000 })];
  const summaryResult: ReportSummary = reportSummary({
    title: '회의 요약',
    overview: '핵심만 요약',
    decisions: ['결정 1'],
    actionItems: [{ task: '문서 작성', owner: '준' }],
    keyTopics: [{ topic: '백엔드 설계', points: ['DDD', 'CQRS'] }],
  });

  const makeDraft = (meetingType: MeetingType = 'general') =>
    MeetingReport.fromEndedMeeting({
      id: reportId,
      meetingId: 'mtg_x',
      code: 'code-x',
      source: 'web',
      meetingType,
      externalReference: NO_EXTERNAL_REFERENCE,
      startedAt,
      endedAt,
      participants: [],
      chat,
    });

  const makeService = (
    opts: {
      summarizerResult?: ReportSummary;
      summarizerError?: Error;
      meetingType?: MeetingType;
      classified?: SummaryKind;
      classifyError?: Error;
    } = {},
  ) => {
    const store = new Map<string, MeetingReport>();
    const draft = makeDraft(opts.meetingType);
    store.set(reportId, draft);
    const saves: string[] = [];
    const { events, publisher } = makeEventPublisher();

    const summarizer = {
      classify: jest.fn(async () => {
        if (opts.classifyError) throw opts.classifyError;
        return opts.classified ?? 'meeting';
      }),
      summarize: jest.fn(async () => {
        if (opts.summarizerError) throw opts.summarizerError;
        return opts.summarizerResult ?? summaryResult;
      }),
    };
    const service = new ReportFinalizationService(
      {
        save: async (r) => {
          store.set(r.id, r);
          saves.push(r.id);
        },
        findById: async (id) => store.get(id) ?? null,
        findByMeetingId: async () => null,
        findPage: async () => ({ items: [], totalItems: 0 }),
      },
      summarizer,
      { now: () => failedAt },
      publisher,
      noopLogger(),
    );
    return { service, store, saves, events, summarizer };
  };

  it('존재하지 않는 reportId면 ReportNotFoundError를 던진다', async () => {
    const { service } = makeService();
    await expect(
      service.completeTranscription({ reportId: 'unknown', transcript }),
    ).rejects.toThrow(ReportNotFoundError);
  });

  it('transcript가 Aggregate에 반영되고 sttStatus가 done으로 전이된다', async () => {
    const { service, store } = makeService();
    await service.completeTranscription({ reportId, transcript });
    const after = store.get(reportId)!;
    expect(after.transcript).toEqual(transcript);
    expect(after.pipeline.sttStatus).toBe('done');
  });

  it('Summarizer.summarize에 transcript+chat+meta를 그대로 전달한다', async () => {
    const { service, summarizer } = makeService();
    await service.completeTranscription({ reportId, transcript });
    expect(summarizer.summarize).toHaveBeenCalledTimes(1);
    expect(summarizer.summarize).toHaveBeenCalledWith(
      {
        transcript,
        chat,
        meta: {
          meetingId: 'mtg_x',
          code: 'code-x',
          startedAt,
          endedAt,
        },
      },
      'meeting',
    );
  });

  it('유형이 스터디면 형식 판정 없이 스터디 형식으로 요약한다', async () => {
    const { service, summarizer } = makeService({ meetingType: 'study' });
    await service.completeTranscription({ reportId, transcript });
    expect(summarizer.classify).not.toHaveBeenCalled();
    expect(summarizer.summarize).toHaveBeenCalledWith(expect.anything(), 'study');
  });

  it('유형이 자동이면 모델이 판정한 형식으로 요약한다', async () => {
    const { service, summarizer } = makeService({ classified: 'seminar' });
    await service.completeTranscription({ reportId, transcript });
    expect(summarizer.classify).toHaveBeenCalledTimes(1);
    expect(summarizer.summarize).toHaveBeenCalledWith(expect.anything(), 'seminar');
  });

  it('형식 판정이 실패하면 일반 형식으로 요약을 이어 간다', async () => {
    const { service, store, summarizer } = makeService({ classifyError: new Error('LLM 503') });
    await service.completeTranscription({ reportId, transcript });
    expect(summarizer.summarize).toHaveBeenCalledWith(expect.anything(), 'general');
    expect(store.get(reportId)!.pipeline.summaryStatus).toBe('done');
  });

  it('성공 시 summary가 Aggregate에 적용되고 summaryStatus가 done이 된다', async () => {
    const { service, store } = makeService();
    await service.completeTranscription({ reportId, transcript });
    const after = store.get(reportId)!;
    expect(after.summary).toEqual(summaryResult);
    expect(after.pipeline.summaryStatus).toBe('done');
  });

  it('성공 시 report.summary.completed → report.finalized 순으로 발행한다', async () => {
    const { service, events } = makeService();
    await service.completeTranscription({ reportId, transcript });
    expect(events.map((e) => e.name)).toEqual([
      REPORT_EVENTS.SUMMARY_COMPLETED,
      REPORT_EVENTS.FINALIZED,
    ]);
    expect(events[0].payload).toEqual({ reportId });
    expect(events[1].payload).toEqual({ reportId });
  });

  it('Summarizer가 throw하면 markSummaryFailed로 전이하고 report.finalized만 발행한다', async () => {
    const { service, store, events } = makeService({
      summarizerError: new Error('LLM 502'),
    });
    await service.completeTranscription({ reportId, transcript });
    const after = store.get(reportId)!;
    expect(after.pipeline.sttStatus).toBe('done');
    expect(after.pipeline.summaryStatus).toBe('failed');
    expect(after.pipeline.failures).toEqual([{ stage: 'summary', error: 'LLM 502', at: failedAt }]);
    expect(events.map((e) => e.name)).toEqual([REPORT_EVENTS.FINALIZED]);
  });
});

describe('ReportFinalizationService.resummarize', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');
  const now = new Date('2026-01-01T01:00:00Z');
  const reportId = 'rep_resum';
  const chat = [chatEntry({ nickname: '준', text: '회의 시작', sentAt: startedAt })];
  const transcript = [transcriptSegment({ text: '안녕하세요', startMs: 0, endMs: 1000 })];
  const firstSummary: ReportSummary = reportSummary({
    title: '1차 요약',
    overview: '처음 요약',
    decisions: [],
    actionItems: [],
    keyTopics: [],
  });
  const newSummary: ReportSummary = reportSummary({
    title: '재요약',
    overview: '새 프롬프트 요약',
    decisions: ['결정 1'],
    actionItems: [],
    keyTopics: [],
  });

  /** STT done + summary done/failed 상태의 회의록을 만든다. */
  const makeReport = (summaryState: 'done' | 'failed' | 'pending'): MeetingReport => {
    const report = MeetingReport.fromEndedMeeting({
      id: reportId,
      meetingId: 'mtg_x',
      code: 'code-x',
      source: 'web',
      meetingType: 'general',
      externalReference: NO_EXTERNAL_REFERENCE,
      startedAt,
      endedAt,
      participants: [],
      chat,
    });
    report.applyTranscript(transcript);
    if (summaryState === 'done') report.applySummary(firstSummary);
    else if (summaryState === 'failed') report.markSummaryFailed('llm boom', endedAt);
    return report;
  };

  const makeService = (
    report: MeetingReport | null,
    opts: { summarizerResult?: ReportSummary; summarizerError?: Error } = {},
  ) => {
    const store = new Map<string, MeetingReport>();
    if (report) store.set(report.id, report);
    const saves: string[] = [];
    const { events, publisher } = makeEventPublisher();
    const summarizer = {
      classify: jest.fn(async (): Promise<SummaryKind> => 'meeting'),
      summarize: jest.fn(async () => {
        if (opts.summarizerError) throw opts.summarizerError;
        return opts.summarizerResult ?? newSummary;
      }),
    };
    const service = new ReportFinalizationService(
      {
        save: async (r) => {
          store.set(r.id, r);
          saves.push(r.id);
        },
        findById: async (id) => store.get(id) ?? null,
        findByMeetingId: async () => null,
        findPage: async () => ({ items: [], totalItems: 0 }),
      },
      summarizer,
      { now: () => now },
      publisher,
      noopLogger(),
    );
    return { service, store, saves, events, summarizer };
  };

  it('존재하지 않는 reportId면 ReportNotFoundError를 던진다', async () => {
    const { service } = makeService(null);
    await expect(service.resummarize('unknown')).rejects.toThrow(ReportNotFoundError);
  });

  it('summary가 pending(파이프라인 진행 중)이면 ReportNotResummarizableError', async () => {
    const { service, summarizer } = makeService(makeReport('pending'));
    await expect(service.resummarize(reportId)).rejects.toThrow(ReportNotResummarizableError);
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });

  it('STT가 실패해 transcript가 없으면 재요약을 거부하고 Summarizer를 호출하지 않는다', async () => {
    // STT 실패 → transcript 없음. 빈 입력으로 LLM을 호출하지 않도록 차단해야 한다.
    const sttFailed = MeetingReport.fromEndedMeeting({
      id: reportId,
      meetingId: 'mtg_x',
      code: 'code-x',
      source: 'web',
      meetingType: 'general',
      externalReference: NO_EXTERNAL_REFERENCE,
      startedAt,
      endedAt,
      participants: [],
      chat,
    });
    sttFailed.markTranscriptionFailed('ai-worker 5xx', endedAt);
    sttFailed.markSummaryFailed('cascade', endedAt);
    const { service, summarizer } = makeService(sttFailed);
    await expect(service.resummarize(reportId)).rejects.toThrow(ReportNotResummarizableError);
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });

  it('저장된 transcript+chat+meta를 Summarizer에 그대로 전달한다', async () => {
    const { service, summarizer } = makeService(makeReport('done'));
    await service.resummarize(reportId);
    expect(summarizer.summarize).toHaveBeenCalledWith(
      {
        transcript,
        chat,
        meta: { meetingId: 'mtg_x', code: 'code-x', startedAt, endedAt },
      },
      'meeting',
    );
  });

  it('성공 시 기존 summary를 새 결과로 교체하고 summaryStatus=done 유지', async () => {
    const { service, store } = makeService(makeReport('done'));
    await service.resummarize(reportId);
    const after = store.get(reportId)!;
    expect(after.summary).toEqual(newSummary);
    expect(after.pipeline.summaryStatus).toBe('done');
  });

  it('실패했던 회의록을 재요약하면 done으로 복구된다', async () => {
    const { service, store } = makeService(makeReport('failed'));
    await service.resummarize(reportId);
    const after = store.get(reportId)!;
    expect(after.summary).toEqual(newSummary);
    expect(after.pipeline.summaryStatus).toBe('done');
  });

  it('성공 시 summary.completed → finalized 순으로 발행한다', async () => {
    const { service, events } = makeService(makeReport('done'));
    await service.resummarize(reportId);
    expect(events.map((e) => e.name)).toEqual([
      REPORT_EVENTS.SUMMARY_COMPLETED,
      REPORT_EVENTS.FINALIZED,
    ]);
    expect(events[0].payload).toEqual({ reportId });
  });

  it('재요약 Summarizer가 throw 하면 에러를 그대로 전파한다(동기 HTTP → 5xx)', async () => {
    const summarizerError = new Error('LLM 503');
    const { service } = makeService(makeReport('done'), { summarizerError });
    // 메시지 문구가 아니라 던져진 에러 인스턴스가 그대로 전파되는지(동일성)를 단언한다.
    await expect(service.resummarize(reportId)).rejects.toBe(summarizerError);
  });

  it('done 회의록 재요약 실패 시 done 상태를 보존하고 저장/이벤트를 하지 않는다(격하 방지)', async () => {
    const { service, store, saves, events } = makeService(makeReport('done'), {
      summarizerError: new Error('LLM 503'),
    });
    await expect(service.resummarize(reportId)).rejects.toThrow();
    const after = store.get(reportId)!;
    expect(after.pipeline.summaryStatus).toBe('done');
    expect(after.summary).toEqual(firstSummary);
    expect(saves).toEqual([]);
    expect(events).toEqual([]);
  });

  it('failed 회의록 재요약 실패 시 기존 failed 상태/failures를 그대로 둔다', async () => {
    const { service, store, saves } = makeService(makeReport('failed'), {
      summarizerError: new Error('LLM 503'),
    });
    await expect(service.resummarize(reportId)).rejects.toThrow();
    const after = store.get(reportId)!;
    expect(after.pipeline.summaryStatus).toBe('failed');
    expect(after.pipeline.failures).toEqual([{ stage: 'summary', error: 'llm boom', at: endedAt }]);
    expect(saves).toEqual([]);
  });

  it('갱신된 MeetingReport를 반환한다', async () => {
    const { service } = makeService(makeReport('done'));
    const result = await service.resummarize(reportId);
    expect(result.summary).toEqual(newSummary);
  });
});

describe('ReportFinalizationService.listPage', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');

  const makeReport = (id: string, mid: string, durationMs: number) =>
    MeetingReport.fromEndedMeeting({
      id,
      meetingId: mid,
      code: `code-${mid}`,
      source: 'web',
      meetingType: 'general',
      externalReference: NO_EXTERNAL_REFERENCE,
      startedAt,
      endedAt: new Date(startedAt.getTime() + durationMs),
      participants: [],
      chat: [],
    });

  const makeService = () => {
    const repoPageMock = jest.fn<Promise<Page<MeetingReport>>, [ReportListCriteria]>(async () => ({
      items: [],
      totalItems: 0,
    }));
    const { publisher } = makeEventPublisher();
    const service = new ReportFinalizationService(
      {
        save: async () => {},
        findById: async () => null,
        findByMeetingId: async () => null,
        findPage: repoPageMock,
      },
      noopSummarizer(),
      { now: () => startedAt },
      publisher,
      noopLogger(),
    );
    return { service, repoPageMock };
  };

  it('Repository.findPage에 criteria를 그대로 위임한다', async () => {
    const { service, repoPageMock } = makeService();
    const criteria = reportListCriteria({ page: 2, size: 7, sort: 'latest' });
    await service.listPage(criteria);
    expect(repoPageMock).toHaveBeenCalledWith(criteria);
  });

  it('Repository가 돌려준 페이지를 그대로 반환한다', async () => {
    const { service, repoPageMock } = makeService();
    const a = makeReport('r1', 'mtg-1', 10 * 60_000);
    const b = makeReport('r2', 'mtg-2', 20 * 60_000);
    repoPageMock.mockResolvedValueOnce({ items: [b, a], totalItems: 2 });
    const result = await service.listPage(reportListCriteria({ page: 1, size: 5, sort: 'latest' }));
    expect(result).toEqual({ items: [b, a], totalItems: 2 });
  });
});

describe('ReportFinalizationService.getById', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');

  const makeReport = (id: string) =>
    MeetingReport.fromEndedMeeting({
      id,
      meetingId: `mtg-${id}`,
      code: `code-${id}`,
      source: 'web',
      meetingType: 'general',
      externalReference: NO_EXTERNAL_REFERENCE,
      startedAt,
      endedAt,
      participants: [],
      chat: [],
    });

  const makeService = (stored: MeetingReport | null) => {
    const { publisher } = makeEventPublisher();
    const service = new ReportFinalizationService(
      {
        save: async () => {},
        findById: async (id) => (stored && stored.id === id ? stored : null),
        findByMeetingId: async () => null,
        findPage: async () => ({ items: [], totalItems: 0 }),
      },
      noopSummarizer(),
      { now: () => endedAt },
      publisher,
      noopLogger(),
    );
    return { service };
  };

  it('존재하는 id면 해당 MeetingReport를 돌려준다', async () => {
    const stored = makeReport('r1');
    const { service } = makeService(stored);
    expect(await service.getById('r1')).toBe(stored);
  });

  it('존재하지 않는 id면 ReportNotFoundError를 던진다', async () => {
    const { service } = makeService(null);
    await expect(service.getById('missing')).rejects.toThrow(ReportNotFoundError);
  });
});

describe('ReportFinalizationService.failTranscription', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');
  const failedAt = new Date('2026-01-01T00:31:00Z');
  const reportId = 'rep_stt_fail';

  const makeDraft = () =>
    MeetingReport.fromEndedMeeting({
      id: reportId,
      meetingId: 'mtg_x',
      code: 'code-x',
      source: 'web',
      meetingType: 'general',
      externalReference: NO_EXTERNAL_REFERENCE,
      startedAt,
      endedAt,
      participants: [],
      chat: [],
    });

  const makeService = () => {
    const store = new Map<string, MeetingReport>();
    store.set(reportId, makeDraft());
    const { events, publisher } = makeEventPublisher();
    const summarizer = noopSummarizer();
    const service = new ReportFinalizationService(
      {
        save: async (r) => {
          store.set(r.id, r);
        },
        findById: async (id) => store.get(id) ?? null,
        findByMeetingId: async () => null,
        findPage: async () => ({ items: [], totalItems: 0 }),
      },
      summarizer,
      { now: () => failedAt },
      publisher,
      noopLogger(),
    );
    return { service, store, events, summarizer };
  };

  it('존재하지 않는 reportId면 ReportNotFoundError를 던진다', async () => {
    const { service } = makeService();
    await expect(
      service.failTranscription({ reportId: 'unknown', error: 'ai-worker timeout' }),
    ).rejects.toThrow(ReportNotFoundError);
  });

  it('STT 실패 시 sttStatus는 failed, summary는 cascade로 skip 처리되어 failed가 된다', async () => {
    const { service, store } = makeService();
    await service.failTranscription({ reportId, error: 'ai-worker 5xx' });
    const after = store.get(reportId)!;
    expect(after.pipeline.sttStatus).toBe('failed');
    expect(after.pipeline.summaryStatus).toBe('failed');
    expect(after.pipeline.failures).toHaveLength(2);
    expect(after.pipeline.failures[0]).toMatchObject({ stage: 'stt', error: 'ai-worker 5xx' });
    expect(after.pipeline.failures[1]).toMatchObject({ stage: 'summary' });
  });

  it('Summarizer 포트는 호출되지 않는다', async () => {
    const { service, summarizer } = makeService();
    await service.failTranscription({ reportId, error: 'ai-worker 5xx' });
    expect(summarizer.summarize).not.toHaveBeenCalled();
  });

  it('isFinalized 상태가 되면 report.finalized 이벤트를 발행한다', async () => {
    const { service, events } = makeService();
    await service.failTranscription({ reportId, error: 'ai-worker 5xx' });
    expect(events.map((e) => e.name)).toEqual([REPORT_EVENTS.FINALIZED]);
    expect(events[0].payload).toEqual({ reportId });
  });
});

describe('ReportFinalizationService.recordNotionPush', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');
  const pushedAt = new Date('2026-01-01T01:00:00Z');
  const reportId = 'rep_notion';

  /** 노션 이슈에서 만들어져 파이프라인이 확정된 회의록. */
  const makeFinalized = (): MeetingReport => {
    const report = MeetingReport.fromEndedMeeting({
      id: reportId,
      meetingId: 'mtg_n',
      code: 'code-n',
      source: 'notion-issue',
      meetingType: 'general',
      externalReference: externalReference({ issueId: 'issue_1' }),
      startedAt,
      endedAt,
      participants: [],
      chat: [],
    });
    report.applyTranscript([]);
    report.applySummary(
      reportSummary({
        title: '요약',
        overview: '개요',
        decisions: [],
        actionItems: [],
        keyTopics: [],
      }),
    );
    return report;
  };

  const makeService = () => {
    const store = new Map<string, MeetingReport>([[reportId, makeFinalized()]]);
    const saved: MeetingReport[] = [];
    const { publisher } = makeEventPublisher();
    const service = new ReportFinalizationService(
      {
        save: async (r) => {
          saved.push(r);
          store.set(r.id, r);
        },
        findById: async (id) => store.get(id) ?? null,
        findByMeetingId: async () => null,
        findPage: async () => ({ items: [], totalItems: 0 }),
      },
      noopSummarizer(),
      { now: () => endedAt },
      publisher,
      noopLogger(),
    );
    return { service, store, saved };
  };

  it('push 영수증을 회의록에 부착하고 저장한다', async () => {
    const { service, store, saved } = makeService();
    await service.recordNotionPush({ reportId, pageId: 'issue_1', at: pushedAt });
    expect(store.get(reportId)!.pushedToNotion).toEqual({ pageId: 'issue_1', at: pushedAt });
    expect(saved).toHaveLength(1);
  });

  it('재푸시하면 최신 영수증으로 갱신한다', async () => {
    const { service, store } = makeService();
    await service.recordNotionPush({ reportId, pageId: 'issue_1', at: pushedAt });
    const later = new Date(pushedAt.getTime() + 60_000);
    await service.recordNotionPush({ reportId, pageId: 'issue_1', at: later });
    expect(store.get(reportId)!.pushedToNotion).toEqual({ pageId: 'issue_1', at: later });
  });

  it('존재하지 않는 reportId면 ReportNotFoundError를 던진다', async () => {
    const { service } = makeService();
    await expect(
      service.recordNotionPush({ reportId: 'unknown', pageId: 'issue_1', at: pushedAt }),
    ).rejects.toThrow(ReportNotFoundError);
  });
});
