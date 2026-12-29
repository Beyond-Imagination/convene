import { NotionFeedbackPort } from '@/notion/domain/ports/notion-feedback.port';
import { FeedbackRateLimiter } from '@/notion/infrastructure/feedback-rate-limiter';
import { TooManyRequestsError } from '@/shared-kernel/domain/errors';
import { stub } from '@/shared-kernel/testing/stub';

import { NotionFeedbackService } from './notion-feedback.service';

const NOW = new Date('2026-10-14T05:30:00.000Z');

const setup = (allowed = true) => {
  const port: jest.Mocked<NotionFeedbackPort> = {
    createIssue: jest.fn().mockResolvedValue(undefined),
    uploadImage: jest.fn().mockResolvedValue('fu-1'),
  };
  const tryAcquire = jest.fn().mockResolvedValue(allowed);
  const limiter = stub<FeedbackRateLimiter>({ tryAcquire });
  const service = new NotionFeedbackService(port, limiter, { now: () => NOW });
  return { port, tryAcquire, service };
};

const request = {
  kind: 'bug' as const,
  summary: '소리가 안 들려요',
  locations: ['meeting' as const],
  imageUploadIds: [],
};

const improvement = {
  kind: 'improvement' as const,
  summary: '다크 모드',
  locations: ['home' as const],
  imageUploadIds: [],
};

const image = { filename: 'a.png', contentType: 'image/png', bytes: new Uint8Array([1]) };

describe('NotionFeedbackService', () => {
  it('접수하면 접수 시각을 붙여 노션 이슈를 만든다', async () => {
    const { port, service } = setup();
    await service.submit(request);
    expect(port.createIssue).toHaveBeenCalledWith({ ...request, reportedAt: NOW });
  });

  it('시간당 상한을 넘으면 TooManyRequestsError를 던지고 이슈를 만들지 않는다', async () => {
    const { port, service } = setup(false);
    await expect(service.submit(request)).rejects.toBeInstanceOf(TooManyRequestsError);
    expect(port.createIssue).not.toHaveBeenCalled();
  });

  it('개선 의견도 같은 경로로 접수하고, 같은 상한을 쓴다', async () => {
    const { port, tryAcquire, service } = setup();
    await service.submit(improvement);
    expect(port.createIssue).toHaveBeenCalledWith({ ...improvement, reportedAt: NOW });
    expect(tryAcquire).toHaveBeenCalledWith('report');
  });

  it('개선 의견도 상한을 넘으면 만들지 않는다', async () => {
    const { port, service } = setup(false);
    await expect(service.submit(improvement)).rejects.toBeInstanceOf(TooManyRequestsError);
    expect(port.createIssue).not.toHaveBeenCalled();
  });

  it('이미지를 올리고 업로드 id를 돌려준다', async () => {
    const { port, tryAcquire, service } = setup();
    expect(await service.uploadImage(image)).toBe('fu-1');
    expect(port.uploadImage).toHaveBeenCalledWith(image);
    expect(tryAcquire).toHaveBeenCalledWith('image');
  });

  it('이미지도 상한을 넘으면 올리지 않는다', async () => {
    const { port, service } = setup(false);
    await expect(service.uploadImage(image)).rejects.toBeInstanceOf(TooManyRequestsError);
    expect(port.uploadImage).not.toHaveBeenCalled();
  });
});
