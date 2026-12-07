import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';

import {
  buildClassifyPrompt,
  buildPrompt,
  CLASSIFY_JSON_SCHEMA,
  summaryJsonSchema,
} from '@/reports/infrastructure/summary-prompt';
import { MeetingSummary } from '@/shared-kernel/domain/value-objects/report-summary';

import { BedrockSummarizer } from './bedrock.summarizer';

/**
 * Bedrock Runtime(Claude Messages API) SummarizerPort 어댑터 spec.
 *
 * 요청: POST https://bedrock-runtime.{region}.amazonaws.com/model/{model}/invoke
 * 응답: { content: [{ type: 'text', text: '<json string>' }], stop_reason, ... }
 */
describe('BedrockSummarizer', () => {
  const model = 'global.anthropic.claude-haiku-5-5';
  const input = {
    transcript: [],
    chat: [],
    meta: {
      meetingId: 'mtg-1',
      code: 'abc12xyz',
      startedAt: new Date('2026-05-21T10:00:00Z'),
      endedAt: new Date('2026-05-21T10:30:00Z'),
    },
  };

  const summaryJson = (actionItems: unknown[]): string =>
    JSON.stringify({
      title: '주간 동기화',
      overview: 'OAuth 마이그레이션 진행 상황을 정리했다.',
      decisions: ['OAuth 2.0 마이그레이션 다음 분기로 확정'],
      actionItems,
      keyTopics: [{ topic: '인증', points: ['JWT 정책'] }],
    });

  const messageResponse = (content: unknown[], stopReason = 'end_turn', status = 200): Response =>
    new Response(
      JSON.stringify({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model,
        content,
        stop_reason: stopReason,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    );

  function setup(response: Response): { summarizer: BedrockSummarizer; fetchMock: jest.Mock } {
    const fetchMock = jest.fn().mockResolvedValue(response);
    const client = new AnthropicBedrock({
      awsRegion: 'ap-northeast-2',
      skipAuth: true,
      maxRetries: 0,
      fetch: fetchMock as unknown as typeof fetch,
    });
    return { summarizer: new BedrockSummarizer(client, model), fetchMock };
  }

  it('Runtime invoke 엔드포인트로 스키마 강제·낮은 effort 요청을 보내고 temperature는 보내지 않는다', async () => {
    const { summarizer, fetchMock } = setup(
      messageResponse([{ type: 'text', text: summaryJson([{ task: '회의록 공유' }]) }]),
    );

    await summarizer.summarize(input, 'meeting');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(
      `https://bedrock-runtime.ap-northeast-2.amazonaws.com/model/${model}/invoke`,
    );
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toEqual(
      expect.objectContaining({
        messages: [{ role: 'user', content: buildPrompt(input, 'meeting') }],
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: summaryJsonSchema('meeting') },
        },
      }),
    );
    expect(body).not.toHaveProperty('temperature');
  });

  it('사고 블록이 앞에 와도 텍스트 블록의 JSON을 요약으로 돌려주고, 빈 owner·due는 없는 값으로 본다', async () => {
    const { summarizer } = setup(
      messageResponse([
        { type: 'thinking', thinking: '', signature: 'sig' },
        {
          type: 'text',
          text: summaryJson([
            { owner: '', task: '회의록 공유', due: '' },
            { owner: 'alice', task: '마이그레이션 PoC 작성' },
          ]),
        },
      ]),
    );

    const summary = (await summarizer.summarize(input, 'meeting')) as MeetingSummary;

    expect(summary.title).toBe('주간 동기화');
    expect(summary.actionItems).toEqual([
      { task: '회의록 공유' },
      { owner: 'alice', task: '마이그레이션 PoC 작성' },
    ]);
  });

  it.each(['refusal', 'max_tokens'])(
    'stop_reason이 %s면 요약 실패로 throw 한다',
    async (stopReason) => {
      const { summarizer } = setup(
        messageResponse([{ type: 'text', text: '{"title":' }], stopReason),
      );

      await expect(summarizer.summarize(input, 'meeting')).rejects.toThrow();
    },
  );

  it('API가 오류 상태를 돌려주면 throw 한다', async () => {
    const { summarizer } = setup(
      new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(summarizer.summarize(input, 'meeting')).rejects.toThrow();
  });

  it('스터디 형식이면 스터디 스키마로 요청하고 스터디 요약을 돌려준다', async () => {
    const study = JSON.stringify({
      title: '3주차',
      overview: '격리 수준을 읽었다.',
      concepts: [{ topic: 'MVCC', points: ['스냅샷'] }],
      qna: [],
      assignments: [],
      notices: [],
    });
    const { summarizer, fetchMock } = setup(messageResponse([{ type: 'text', text: study }]));

    const summary = await summarizer.summarize(input, 'study');

    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.output_config.format.schema).toEqual(summaryJsonSchema('study'));
    expect(body.messages[0].content).toBe(buildPrompt(input, 'study'));
    expect(summary.kind).toBe('study');
  });

  it('형식 판정은 판정 스키마로 요청하고 모델이 고른 형식을 돌려준다', async () => {
    const { summarizer, fetchMock } = setup(
      messageResponse([{ type: 'text', text: JSON.stringify({ kind: 'seminar' }) }]),
    );

    await expect(summarizer.classify(input)).resolves.toBe('seminar');

    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.output_config.format.schema).toEqual(CLASSIFY_JSON_SCHEMA);
    expect(body.messages[0].content).toBe(buildClassifyPrompt(input));
  });
});
