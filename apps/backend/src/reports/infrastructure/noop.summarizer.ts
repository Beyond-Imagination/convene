import { Injectable, Logger } from '@nestjs/common';

import { SummarizerInput, SummarizerPort } from '@/reports/domain/ports/summarizer.port';
import {
  generalSummary,
  ReportSummary,
  SummaryKind,
} from '@/shared-kernel/domain/value-objects/report-summary';

/**
 * SummarizerPort의 부트스트랩 fallback 구현체.
 *
 * 실제 LLM 어댑터가 환경마다 준비돼 있지 않을 수 있어, 어댑터 미설정 상태에서도 회의록 파이프라인이
 * finalize까지 진행되도록 placeholder 요약을 돌려준다. 형식은 판정하지 않고 일반 형식으로 둔다.
 */
@Injectable()
export class NoopSummarizer implements SummarizerPort {
  private readonly logger = new Logger(NoopSummarizer.name);

  async classify(_input: SummarizerInput): Promise<SummaryKind> {
    return 'general';
  }

  async summarize(_input: SummarizerInput, _kind: SummaryKind): Promise<ReportSummary> {
    this.logger.warn(
      'NoopSummarizer가 호출되었습니다. 실제 LLM 어댑터(SummarizerPort)로 교체하세요.',
    );
    return generalSummary({
      title: '(요약 미적용)',
      overview: 'Summarizer 어댑터가 설정되지 않아 자동 요약을 건너뛰었습니다.',
      keyTopics: [],
      actionItems: [],
    });
  }
}
