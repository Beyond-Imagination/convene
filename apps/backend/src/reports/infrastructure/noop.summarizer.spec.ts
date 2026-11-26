import { transcriptSegment } from '@/reports/domain/entries/transcript-segment';
import { chatEntry } from '@/shared-kernel/domain/value-objects/chat-entry';

import { NoopSummarizer } from './noop.summarizer';

describe('NoopSummarizer', () => {
  const startedAt = new Date('2026-01-01T00:00:00Z');
  const endedAt = new Date('2026-01-01T00:30:00Z');
  const input = {
    transcript: [transcriptSegment({ text: '안녕', startMs: 0, endMs: 100 })],
    chat: [chatEntry({ nickname: 'a', text: '하이', sentAt: startedAt })],
    meta: { meetingId: 'mtg-x', code: 'code-x', startedAt, endedAt },
  };

  it('형식 판정은 하지 않고 일반 형식으로 둔다', async () => {
    await expect(new NoopSummarizer().classify(input)).resolves.toBe('general');
  });

  it('요청 형식과 무관하게 일반 형식 placeholder를 돌려준다', async () => {
    const summarizer = new NoopSummarizer();
    const summary = await summarizer.summarize(input, 'study');
    expect(summary).toEqual({
      kind: 'general',
      title: '(요약 미적용)',
      overview: expect.any(String),
      keyTopics: [],
      actionItems: [],
    });
    await expect(summarizer.summarize({ ...input, transcript: [] }, 'meeting')).resolves.toEqual(
      summary,
    );
  });
});
