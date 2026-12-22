'use client';

import {
  FEEDBACK_KINDS,
  FEEDBACK_LIMITS,
  FEEDBACK_LOCATION_LABELS,
  FEEDBACK_LOCATIONS,
  type FeedbackKind,
  type FeedbackLocation,
} from '@convene/shared-interfaces';
import { useId } from 'react';

import type { EnvironmentRow } from '@/feature/feedback/hooks/useBugReportViewModel';
import type {
  FeedbackErrorKind,
  FeedbackImageError,
  UseFeedbackForm,
} from '@/feature/feedback/hooks/useFeedbackForm';
import { useFeedbackViewModel } from '@/feature/feedback/hooks/useFeedbackViewModel';
import { Dialog } from '@/shared/Dialog';

const IMAGE_ERROR_TEXT: Readonly<Record<FeedbackImageError, string>> = {
  type: 'PNG·JPEG·GIF·WebP 이미지만 올릴 수 있어요.',
  size: '이미지 한 장은 5MB 이하여야 해요.',
  count: `이미지는 ${FEEDBACK_LIMITS.imagesMax}장까지 올릴 수 있어요.`,
};

const SUBMIT_ERROR_TEXT: Readonly<Record<FeedbackErrorKind, string>> = {
  'rate-limited': '피드백이 잠시 많이 몰렸어요. 잠시 뒤 다시 보내 주세요.',
  unavailable: '지금은 피드백을 받을 수 없어요. 팀에 직접 알려 주세요.',
  'too-large': '이미지가 너무 커서 보내지 못했어요. 더 작은 이미지로 바꿔 주세요.',
  failed: '보내지 못했어요. 잠시 뒤 다시 시도해 주세요.',
};

/** 탭마다 다른 문구. 양식 구조는 같다. */
interface FormCopy {
  readonly summaryLabel: string;
  readonly summaryHint?: string;
  readonly summaryPlaceholder: string;
  readonly locationLabel: string;
  readonly imageLabel: string;
  readonly imageHint: string;
  readonly detailLabel: string;
  readonly detailHint: string;
  readonly detailPlaceholder: string;
  readonly submitLabel: string;
  readonly doneTitle: string;
}

const COPY: Readonly<Record<FeedbackKind, FormCopy>> = {
  bug: {
    summaryLabel: '무슨 일이 있었나요',
    summaryPlaceholder: '예) 회의에 입장했는데 상대방 소리가 들리지 않았어요.',
    locationLabel: '어디서 발생했나요',
    imageLabel: '화면 캡쳐',
    imageHint: '있으면 훨씬 빨리 찾아요',
    detailLabel: '어떻게 하면 다시 일어나나요',
    detailHint: '몰라도 괜찮아요',
    detailPlaceholder: '예) 화면 공유를 켠 채로 카메라를 끄면 내 화면이 멈춰요.',
    submitLabel: '버그 제보 보내기',
    doneTitle: '버그 제보가 접수됐어요',
  },
  improvement: {
    summaryLabel: '무엇이 바뀌면 좋을까요',
    summaryHint: '이슈 제목이 돼요',
    summaryPlaceholder: '예) 회의록에서 내가 말한 부분만 모아 볼 수 있으면 좋겠어요.',
    locationLabel: '어느 화면에 관한 의견인가요',
    imageLabel: '참고 이미지',
    imageHint: '스케치·다른 서비스 화면',
    detailLabel: '왜 필요한가요',
    detailHint: '어떤 상황에서 불편했는지',
    detailPlaceholder: '예) 회의가 길면 내 발언을 찾느라 전체를 다시 읽어야 해요.',
    submitLabel: '개선 의견 보내기',
    doneTitle: '개선 의견이 접수됐어요',
  },
};

const TAB_LABEL: Readonly<Record<FeedbackKind, string>> = {
  bug: '버그 제보',
  improvement: '개선 의견',
};

const textareaClass =
  'border-border bg-paper text-text text-body placeholder:text-muted/60 focus:border-accent focus:ring-accent/20 w-full resize-y rounded-xl border px-3.5 py-2.5 outline-none transition-[border-color,box-shadow] focus:ring-4';

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function CheckIcon({ className }: { readonly className?: string }) {
  return (
    <svg
      {...iconProps}
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function TabIcon({ tab }: { readonly tab: FeedbackKind }) {
  return tab === 'bug' ? (
    <svg
      {...iconProps}
      className="h-4 w-4"
    >
      <path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </svg>
  ) : (
    <svg
      {...iconProps}
      className="h-4 w-4"
    >
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" />
    </svg>
  );
}

/** 두 탭의 폭을 같게 두고, 선택 표시가 그 사이를 미끄러져 옮긴다. */
function FeedbackKinds({
  tab,
  panelId,
  onSelect,
}: {
  readonly tab: FeedbackKind;
  readonly panelId: string;
  readonly onSelect: (tab: FeedbackKind) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="피드백 종류"
      className="border-border bg-surface relative grid grid-cols-2 self-start rounded-full border p-1"
    >
      <span
        aria-hidden="true"
        className={`bg-accent absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none ${tab === 'bug' ? 'translate-x-0' : 'translate-x-full'}`}
      />
      {FEEDBACK_KINDS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={tab === key}
          aria-controls={panelId}
          onClick={() => onSelect(key)}
          className="text-meta text-muted hover:text-text aria-selected:text-accent-fg aria-selected:hover:text-accent-fg relative flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 font-bold transition-colors duration-200"
        >
          <TabIcon tab={key} />
          {TAB_LABEL[key]}
        </button>
      ))}
    </div>
  );
}

function FieldHead({
  label,
  htmlFor,
  labelId,
  hint,
  required = false,
}: {
  readonly label: string;
  readonly htmlFor?: string;
  readonly labelId?: string;
  readonly hint?: string;
  readonly required?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {htmlFor === undefined ? (
        <span
          id={labelId}
          className="text-meta text-text font-bold"
        >
          {label}
        </span>
      ) : (
        <label
          htmlFor={htmlFor}
          className="text-meta text-text font-bold"
        >
          {label}
        </label>
      )}
      {required && (
        <span className="bg-danger/10 text-danger-on text-cap rounded-full px-1.5 py-0.5 font-semibold">
          필수
        </span>
      )}
      {hint !== undefined && <span className="text-cap text-muted">{hint}</span>}
    </div>
  );
}

function LocationChips({
  form,
  label,
}: {
  readonly form: UseFeedbackForm;
  readonly label: string;
}) {
  const labelId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col gap-2"
    >
      <FieldHead
        label={label}
        labelId={labelId}
        required
      />
      <div className="flex flex-wrap gap-1.5">
        {FEEDBACK_LOCATIONS.map((location: FeedbackLocation) => {
          const checked = form.locations.includes(location);
          return (
            <label
              key={location}
              className="relative cursor-pointer"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => form.toggleLocation(location)}
                className="peer sr-only"
              />
              <span className="border-border bg-paper text-muted text-meta hover:border-accent/60 hover:text-text peer-checked:border-accent peer-checked:bg-accent/10 peer-checked:text-accent-on peer-focus-visible:ring-accent/30 flex items-center gap-1 rounded-full border px-3 py-1.5 font-semibold transition-colors peer-focus-visible:ring-4">
                {checked && <CheckIcon className="h-3.5 w-3.5" />}
                {FEEDBACK_LOCATION_LABELS[location]}
              </span>
            </label>
          );
        })}
      </div>
      {form.locations.includes('other') && (
        <input
          aria-label="그 외 설명"
          value={form.fields.otherLocation}
          onChange={(e) => form.setField('otherLocation', e.target.value)}
          maxLength={FEEDBACK_LIMITS.shortTextMax}
          placeholder="어느 화면인지 적어 주세요"
          className={textareaClass}
        />
      )}
    </div>
  );
}

/** 5칸 고정 그리드라 몇 장이든 한 줄에 들어간다. 다 차면 + 칸이 빠진다. */
function ImageGrid({
  form,
  label,
  hint,
}: {
  readonly form: UseFeedbackForm;
  readonly label: string;
  readonly hint: string;
}) {
  const inputId = useId();
  const full = form.images.length >= FEEDBACK_LIMITS.imagesMax;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <FieldHead
        label={label}
        htmlFor={inputId}
        hint={hint}
      />
      <ul className="grid max-w-[22rem] grid-cols-5 gap-1.5">
        {form.images.map((image) => (
          <li
            key={image.id}
            className="border-border bg-paper relative aspect-square overflow-hidden rounded-lg border"
          >
            {/* 로컬 blob 미리보기라 next/image 최적화 대상이 아니다. */}
            <img
              src={image.previewUrl}
              alt={image.name}
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => form.removeImage(image.id)}
              aria-label={`${image.name} 빼기`}
              className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-xs leading-none text-white transition-colors hover:bg-black/80"
            >
              ×
            </button>
          </li>
        ))}
        {!full && (
          <li>
            <label
              htmlFor={inputId}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                form.addImages(Array.from(e.dataTransfer.files));
              }}
              className="border-border bg-paper text-muted hover:border-accent/60 hover:text-text flex aspect-square cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed transition-colors"
            >
              <svg
                {...iconProps}
                className="h-5 w-5"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span className="text-cap font-mono">
                {form.images.length}/{FEEDBACK_LIMITS.imagesMax}
              </span>
              <input
                id={inputId}
                type="file"
                accept={FEEDBACK_LIMITS.imageTypes.join(',')}
                multiple
                onChange={(e) => {
                  form.addImages(Array.from(e.target.files ?? []));
                  // 같은 파일을 지웠다가 다시 고를 수 있게 비운다.
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
          </li>
        )}
      </ul>
      {form.imageError !== null ? (
        <p className="text-danger-on text-cap">{IMAGE_ERROR_TEXT[form.imageError]}</p>
      ) : (
        <p className="text-cap text-muted">
          {full
            ? '5장을 다 채웠어요. 바꾸려면 하나를 빼 주세요.'
            : 'PNG·JPEG·GIF·WebP · 장당 5MB · 끌어다 놓아도 돼요'}
        </p>
      )}
    </div>
  );
}

/** 브라우저가 아는 값은 묻지 않고, 펼쳐 볼 수만 있게 한 줄로 보여 준다. */
function EnvironmentInfo({ rows }: { readonly rows: ReadonlyArray<EnvironmentRow> }) {
  return (
    <details className="text-cap text-muted group min-w-0">
      <summary className="hover:text-text flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
        <svg
          {...iconProps}
          className="text-accent-on h-4 w-4 shrink-0"
        >
          <rect
            x="2"
            y="3"
            width="20"
            height="14"
            rx="2"
          />
          <path d="M8 21h8M12 17v4" />
        </svg>
        <span>사용 환경은 자동으로 함께 보내요</span>
        <svg
          {...iconProps}
          className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <dl className="border-border bg-surface mt-2 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 rounded-xl border px-4 py-3">
        {rows.map((row) => (
          <div
            key={row.label}
            className="contents"
          >
            <dt className="font-semibold">{row.label}</dt>
            <dd className="text-text break-all font-mono">{row.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function SubmittedNotice({
  title,
  onReset,
}: {
  readonly title: string;
  readonly onReset: () => void;
}) {
  return (
    <div className="border-border bg-surface flex flex-col items-center gap-4 rounded-2xl border px-6 py-10 text-center">
      <span className="bg-accent text-accent-fg grid h-14 w-14 place-items-center rounded-full">
        <CheckIcon className="h-7 w-7" />
      </span>
      <div className="flex flex-col gap-1.5">
        <p
          role="status"
          className="text-title text-text font-bold"
        >
          {title}
        </p>
        <p className="text-muted text-body">알려 주셔서 고맙습니다. 팀이 확인할게요.</p>
      </div>
      <button
        type="button"
        onClick={onReset}
        className="btn-ghost"
      >
        하나 더 보내기
      </button>
    </div>
  );
}

function FeedbackForm({
  form,
  copy,
  environment,
  flat,
}: {
  readonly form: UseFeedbackForm;
  readonly copy: FormCopy;
  /** 버그 제보에만 있다. */
  readonly environment?: ReadonlyArray<EnvironmentRow>;
  /** 모달 안에서는 모달 자체가 카드라 테두리를 걷는다. */
  readonly flat: boolean;
}) {
  const summaryId = useId();
  const detailId = useId();

  if (form.status === 'done') {
    return (
      <SubmittedNotice
        title={copy.doneTitle}
        onReset={form.reset}
      />
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void form.submit();
      }}
      className="flex flex-col gap-4"
    >
      <div
        className={`flex flex-col gap-5 ${flat ? '' : 'border-border bg-surface rounded-2xl border p-5 md:p-6'}`}
      >
        <div className="flex flex-col gap-2">
          <FieldHead
            label={copy.summaryLabel}
            htmlFor={summaryId}
            hint={copy.summaryHint}
            required
          />
          <textarea
            id={summaryId}
            value={form.fields.summary}
            onChange={(e) => form.setField('summary', e.target.value)}
            maxLength={FEEDBACK_LIMITS.summaryMax}
            rows={2}
            placeholder={copy.summaryPlaceholder}
            className={textareaClass}
          />
        </div>

        <div className="grid gap-5 md:grid-cols-[1.4fr_1fr]">
          <LocationChips
            form={form}
            label={copy.locationLabel}
          />
          <ImageGrid
            form={form}
            label={copy.imageLabel}
            hint={copy.imageHint}
          />
        </div>

        <div className="flex flex-col gap-2">
          <FieldHead
            label={copy.detailLabel}
            htmlFor={detailId}
            hint={copy.detailHint}
          />
          <textarea
            id={detailId}
            value={form.fields.detail}
            onChange={(e) => form.setField('detail', e.target.value)}
            maxLength={FEEDBACK_LIMITS.textMax}
            rows={2}
            placeholder={copy.detailPlaceholder}
            className={textareaClass}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          {form.errorKind !== null ? (
            <p
              role="alert"
              className="text-danger-on text-meta font-semibold"
            >
              {SUBMIT_ERROR_TEXT[form.errorKind]}
            </p>
          ) : (
            environment !== undefined && <EnvironmentInfo rows={environment} />
          )}
        </div>
        <button
          type="submit"
          disabled={!form.canSubmit}
          className="btn-primary shrink-0"
        >
          {form.status === 'submitting' ? '보내는 중…' : copy.submitLabel}
        </button>
      </div>
    </form>
  );
}

/** 피드백 페이지와 회의 중 모달이 함께 쓴다. 버그 제보·개선 의견을 탭으로 오간다. */
export function FeedbackPanel({
  meetingCode,
  location,
  flat = false,
}: {
  readonly meetingCode?: string;
  readonly location?: FeedbackLocation;
  readonly flat?: boolean;
}) {
  const vm = useFeedbackViewModel({ meetingCode, location });
  const panelId = useId();
  return (
    <div className="flex flex-col gap-4">
      <FeedbackKinds
        tab={vm.tab}
        panelId={panelId}
        onSelect={vm.selectTab}
      />
      {/* key 가 바뀌면 다시 그려지며 들어오는 방향에서 밀려 들어온다. */}
      <div
        key={vm.tab}
        id={panelId}
        role="tabpanel"
        aria-label={TAB_LABEL[vm.tab]}
        className={`motion-reduce:animate-none ${vm.direction === 'right' ? 'animate-tab-in-right' : 'animate-tab-in-left'}`}
      >
        {vm.tab === 'bug' ? (
          <FeedbackForm
            form={vm.bug}
            copy={COPY.bug}
            environment={vm.bug.environment}
            flat={flat}
          />
        ) : (
          <FeedbackForm
            form={vm.improvement}
            copy={COPY.improvement}
            flat={flat}
          />
        )}
      </div>
    </div>
  );
}

/** 회의를 떠나지 않고 피드백을 보내는 모달. 회의 코드와 위치(회의 화면)를 미리 채운다. */
export function FeedbackDialog({
  isOpen,
  onClose,
  meetingCode,
}: {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly meetingCode?: string;
}) {
  if (!isOpen) return null;
  return (
    <Dialog
      title="피드백"
      closeLabel="피드백 닫기"
      onClose={onClose}
      width="lg"
    >
      <FeedbackPanel
        meetingCode={meetingCode}
        location="meeting"
        flat
      />
    </Dialog>
  );
}
