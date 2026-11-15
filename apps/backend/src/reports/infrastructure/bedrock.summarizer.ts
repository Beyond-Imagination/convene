import { AnthropicBedrockMantle } from '@anthropic-ai/bedrock-sdk';
import { Injectable } from '@nestjs/common';

import { SummarizerInput, SummarizerPort } from '@/reports/domain/ports/summarizer.port';
import { ReportSummary } from '@/shared-kernel/domain/value-objects/report-summary';

/**
 * AWS Bedrock(Claude) Messages API 기반 SummarizerPort 어댑터.
 *
 * 인증·재시도·타임아웃은 주입받은 SDK 클라이언트가 맡는다.
 */
@Injectable()
export class BedrockSummarizer implements SummarizerPort {
  constructor(
    private readonly client: AnthropicBedrockMantle,
    private readonly model: string,
  ) {}

  summarize(_input: SummarizerInput): Promise<ReportSummary> {
    throw new Error('not implemented');
  }
}
