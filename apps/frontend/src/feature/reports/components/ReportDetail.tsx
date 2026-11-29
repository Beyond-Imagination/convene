'use client';

import type {
  ReportActionItemWire,
  ReportDetailResponse,
  ReportKeyTopicWire,
  ReportQnAWire,
  ReportSummaryWire,
} from '@convene/shared-interfaces';
import type { ReactNode } from 'react';

import type { UseReportDetailViewModel } from '@/feature/reports/hooks/useReportDetailViewModel';

export type ReportDetailProps = UseReportDetailViewModel;

const formatDate = (iso: string): string => {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
};

function Section({
  title,
  testId,
  children,
}: {
  readonly title: string;
  readonly testId?: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      aria-label={title}
    >
      <h3 className="cap border-border mb-4 border-b pb-2.5 md:tracking-[0.13em]">{title}</h3>
      {children}
    </section>
  );
}

function SummarySection({ summary }: { readonly summary: ReportSummaryWire }) {
  return (
    <div
      data-testid="report-summary"
      className="flex flex-col gap-8 md:gap-9"
    >
      <div>
        <h2 className="text-text text-title font-bold tracking-[-0.024em]">{summary.title}</h2>
        <p className="text-text/80 text-body mt-3 whitespace-pre-line text-pretty leading-[1.85]">
          {summary.overview}
        </p>
      </div>

      {sectionsOf(summary).map(
        ([title, items, body]) =>
          items > 0 && (
            <Section
              key={title}
              title={title}
            >
              {body}
            </Section>
          ),
      )}
    </div>
  );
}

function NumberedList({ items }: { readonly items: ReadonlyArray<string> }) {
  return (
    <ul className="text-text text-body flex flex-col gap-3 leading-relaxed">
      {items.map((d, i) => (
        <li
          key={i}
          className="flex gap-4"
        >
          <span className="text-accent-on shrink-0 pt-0.5 font-mono text-sm font-semibold">
            {String(i + 1).padStart(2, '0')}
          </span>
          <span>{d}</span>
        </li>
      ))}
    </ul>
  );
}

function ActionList({ items }: { readonly items: ReadonlyArray<ReportActionItemWire> }) {
  return (
    <ul className="text-text text-body flex flex-col gap-3">
      {items.map((a, i) => (
        <li
          key={i}
          className="flex flex-wrap items-baseline gap-x-4 gap-y-1"
        >
          {a.owner !== undefined && <strong className="min-w-[52px] font-bold">{a.owner}</strong>}
          <span className="flex-1">{a.task}</span>
          {a.due !== undefined && <span className="text-muted font-mono text-sm">({a.due})</span>}
        </li>
      ))}
    </ul>
  );
}

function PointGroups({
  items,
}: {
  readonly items: ReadonlyArray<{ heading: string; sub?: string; points: ReadonlyArray<string> }>;
}) {
  return (
    <ul className="flex flex-col gap-6">
      {items.map((t, i) => (
        <li key={i}>
          <strong className="text-text block font-bold tracking-[-0.018em]">
            {t.heading}
            {t.sub !== undefined && <span className="text-muted ml-2 font-medium">{t.sub}</span>}
          </strong>
          <ul className="border-border text-text/80 text-body mt-3 flex flex-col gap-2 border-l pl-4 leading-[1.8]">
            {t.points.map((p, j) => (
              <li key={j}>{p}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function QnAList({ items }: { readonly items: ReadonlyArray<ReportQnAWire> }) {
  return (
    <ul className="text-body flex flex-col gap-5">
      {items.map((q, i) => (
        <li key={i}>
          <strong className="text-text block font-bold">{q.question}</strong>
          {q.answer === undefined ? (
            <span className="text-muted mt-2 block font-mono text-sm">미해결</span>
          ) : (
            <p className="text-text/80 mt-2 leading-[1.8]">{q.answer}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

const topics = (items: ReadonlyArray<ReportKeyTopicWire>) =>
  items.map((t) => ({ heading: t.topic, points: t.points }));

/** 형식별 섹션: [제목, 항목 수(0이면 섹션째 숨김), 본문]. */
function sectionsOf(summary: ReportSummaryWire): Array<[string, number, ReactNode]> {
  switch (summary.kind) {
    case 'meeting':
      return [
        ['결정 사항', summary.decisions.length, <NumberedList items={summary.decisions} />],
        ['액션 아이템', summary.actionItems.length, <ActionList items={summary.actionItems} />],
        ['핵심 토픽', summary.keyTopics.length, <PointGroups items={topics(summary.keyTopics)} />],
      ];
    case 'study':
      return [
        ['학습 내용', summary.concepts.length, <PointGroups items={topics(summary.concepts)} />],
        ['질문과 답', summary.qna.length, <QnAList items={summary.qna} />],
        ['과제', summary.assignments.length, <ActionList items={summary.assignments} />],
        ['안내', summary.notices.length, <NumberedList items={summary.notices} />],
      ];
    case 'seminar':
      return [
        [
          '발표별 정리',
          summary.sessions.length,
          <PointGroups
            items={summary.sessions.map((s) => ({
              heading: s.title,
              sub: s.speaker,
              points: s.points,
            }))}
          />,
        ],
        ['질문과 답', summary.qna.length, <QnAList items={summary.qna} />],
        ['핵심 인사이트', summary.takeaways.length, <NumberedList items={summary.takeaways} />],
        ['안내', summary.notices.length, <NumberedList items={summary.notices} />],
      ];
    case 'general':
      return [
        ['주요 내용', summary.keyTopics.length, <PointGroups items={topics(summary.keyTopics)} />],
        ['후속 작업', summary.actionItems.length, <ActionList items={summary.actionItems} />],
      ];
  }
}

function Body({ report }: { readonly report: ReportDetailResponse }) {
  return (
    <article className="mx-auto w-full max-w-[720px]">
      <header className="border-border border-b pb-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="cap md:tracking-[0.12em]">회의록 · {report.code}</span>
          {report.pushedToNotion !== null && (
            <span className="text-accent-on text-cap shrink-0 font-mono font-semibold tracking-[0.08em]">
              NOTION 동기화됨
            </span>
          )}
        </div>
        <h1 className="text-text text-display font-extrabold tracking-[-0.038em]">
          {report.title ?? `회의록 ${report.code}`}
        </h1>
        <p className="text-muted text-meta mt-3 font-mono font-medium">
          {formatDate(report.startedAt)} ~ {formatDate(report.endedAt)}
        </p>
      </header>

      <div className="flex flex-col gap-8 pt-8 md:gap-9 md:pt-9">
        {report.summary !== null ? (
          <SummarySection summary={report.summary} />
        ) : (
          <p
            data-testid="summary-pending"
            role="status"
            aria-live="polite"
            className="text-muted text-body py-10 text-center"
          >
            요약이 진행 중입니다…
          </p>
        )}

        <div className="grid gap-8 md:grid-cols-2 md:gap-9">
          <Section
            title="참가자"
            testId="report-participants"
          >
            <ul className="flex flex-wrap gap-2.5">
              {report.participants.map((p) => (
                <li
                  key={p.id}
                  className="border-border text-text rounded-full border px-4 py-1.5 text-sm font-semibold"
                >
                  {p.nickname}
                </li>
              ))}
            </ul>
          </Section>

          <Section
            title="채팅 로그"
            testId="report-chat"
          >
            <ul className="text-text/80 flex flex-col gap-2 text-sm leading-relaxed">
              {report.chat.map((c, i) => (
                <li
                  key={i}
                  data-testid="report-chat-entry"
                >
                  <strong className="text-text font-bold">{c.nickname}</strong> {c.text}
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </article>
  );
}

/**
 * 회의록 상세 페이지의 dumb View.
 *
 * ViewModel의 status 머신을 그대로 분기 렌더하고, summary/participants/chat을 각각 섹션으로 보여준다.
 * STT/요약 파이프라인이 아직 끝나지 않은(pending/processing) 상태는 "진행 중" 안내로 분기.
 */
export function ReportDetail({ status, report, errorMessage }: ReportDetailProps) {
  if (status === 'loading' || status === 'idle') {
    return (
      <p
        role="status"
        aria-live="polite"
        className="text-muted text-body py-16 text-center"
      >
        불러오는 중…
      </p>
    );
  }

  if (status === 'not-found') {
    return (
      <p
        data-testid="report-not-found"
        className="text-muted text-body py-20 text-center"
      >
        회의록을 찾을 수 없습니다.
      </p>
    );
  }

  if (status === 'error' || report === null) {
    return (
      <p
        role="alert"
        className="text-danger-on text-body py-16 text-center"
      >
        {errorMessage ?? '오류가 발생했습니다.'}
      </p>
    );
  }

  return <Body report={report} />;
}
