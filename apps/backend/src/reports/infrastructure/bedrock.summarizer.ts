import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';
import { Injectable } from '@nestjs/common';

import { SummarizerInput, SummarizerPort } from '@/reports/domain/ports/summarizer.port';
import {
  buildClassifyPrompt,
  buildPrompt,
  CLASSIFY_JSON_SCHEMA,
  parseSummaryKind,
  parseSummaryResponse,
  summaryJsonSchema,
} from '@/reports/infrastructure/summary-prompt';
import { ReportSummary, SummaryKind } from '@/shared-kernel/domain/value-objects/report-summary';

const MAX_TOKENS = 16_000;

/** 요약은 정해진 틀을 채우는 일이라 깊은 사고가 필요 없다. 사고 토큰도 출력으로 과금된다. */
const SUMMARY_EFFORT = 'low';

/**
 * AWS Bedrock(Claude) Messages API 기반 SummarizerPort 어댑터.
 *
 * 인증·재시도·타임아웃은 주입받은 SDK 클라이언트가 맡는다.
 * 끝까지 답하지 않은 응답(거절·토큰 한도 등)과 JSON 깨짐은 throw 되어 `markSummaryFailed`로 전이한다.
 */
@Injectable()
export class BedrockSummarizer implements SummarizerPort {
  constructor(
    private readonly client: AnthropicBedrock,
    private readonly model: string,
  ) {}

  async classify(input: SummarizerInput): Promise<SummaryKind> {
    return parseSummaryKind(
      await this.generateJson(buildClassifyPrompt(input), CLASSIFY_JSON_SCHEMA),
    );
  }

  async summarize(input: SummarizerInput, kind: SummaryKind): Promise<ReportSummary> {
    const json = await this.generateJson(buildPrompt(input, kind), summaryJsonSchema(kind));
    return parseSummaryResponse(json, kind);
  }

  private async generateJson(prompt: string, schema: Record<string, unknown>): Promise<unknown> {
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
      output_config: {
        effort: SUMMARY_EFFORT,
        format: { type: 'json_schema', schema },
      },
    });

    if (message.stop_reason !== 'end_turn') {
      throw new Error(`Bedrock messages response stopped early: ${message.stop_reason}`);
    }
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
    if (text.length === 0) {
      throw new Error('Bedrock messages response has no text');
    }
    return JSON.parse(text) as unknown;
  }
}
