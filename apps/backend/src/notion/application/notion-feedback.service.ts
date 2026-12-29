import { Inject, Injectable } from '@nestjs/common';

import {
  FeedbackImage,
  FeedbackSubmission,
  NOTION_FEEDBACK,
  NotionFeedbackPort,
} from '@/notion/domain/ports/notion-feedback.port';
import {
  FeedbackRateKind,
  FeedbackRateLimiter,
} from '@/notion/infrastructure/feedback-rate-limiter';
import { TooManyRequestsError } from '@/shared-kernel/domain/errors';
import { SystemClock } from '@/shared-kernel/infrastructure/system.clock';

const RATE_LIMITED_MESSAGE = '피드백이 잠시 많이 몰렸습니다. 잠시 뒤 다시 보내 주세요.';

/** Convene 화면에서 받은 버그 제보·개선 의견을 노션 이슈로 접수한다. 두 종류가 상한을 나눠 쓴다. */
@Injectable()
export class NotionFeedbackService {
  constructor(
    @Inject(NOTION_FEEDBACK) private readonly port: NotionFeedbackPort,
    private readonly limiter: FeedbackRateLimiter,
    private readonly clock: SystemClock,
  ) {}

  async submit(submission: FeedbackSubmission): Promise<void> {
    await this.acquire('report');
    await this.port.createIssue({ ...submission, reportedAt: this.clock.now() });
  }

  async uploadImage(image: FeedbackImage): Promise<string> {
    await this.acquire('image');
    return this.port.uploadImage(image);
  }

  private async acquire(kind: FeedbackRateKind): Promise<void> {
    if (!(await this.limiter.tryAcquire(kind))) {
      throw new TooManyRequestsError(RATE_LIMITED_MESSAGE);
    }
  }
}
