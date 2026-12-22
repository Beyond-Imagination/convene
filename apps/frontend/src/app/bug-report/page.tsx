import { FeedbackPanel } from '@/feature/feedback/components/FeedbackPanel';
import { AppHeader } from '@/shared/AppHeader';

/** `/bug-report` — 버그 제보·개선 의견을 노션 이슈로 접수한다. 회의 중에는 같은 패널을 모달로 연다. */
export default function FeedbackPage() {
  return (
    <div className="bg-paper flex min-h-screen flex-col">
      <AppHeader current="feedback" />

      <main className="px-gutter flex flex-1 flex-col py-6 md:py-10">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h1 className="text-display text-text font-extrabold tracking-[-0.03em]">피드백</h1>
            <p className="text-muted text-meta">
              겪은 문제나 바라는 점을 알려 주세요. 노션 이슈로 등록돼 팀이 확인합니다.
            </p>
          </div>
          <FeedbackPanel />
        </div>
      </main>
    </div>
  );
}
