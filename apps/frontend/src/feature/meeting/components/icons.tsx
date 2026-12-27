/*
 * 회의 컨트롤 바용 인라인 SVG 아이콘 모음. 모두 24x24 stroke 기반.
 * 버튼의 접근성 이름은 별도 텍스트 라벨이 담당하므로 아이콘 자체는 aria-hidden으로 둔다.
 */

import type { ReactionKind } from '@convene/shared-interfaces';

/** 리액션 종류별 이모지와 접근성 이름. 컨트롤 바 picker와 타일이 같이 쓴다. */
export const REACTION_EMOJI: Readonly<
  Record<ReactionKind, { readonly glyph: string; readonly label: string }>
> = {
  thumbsUp: { glyph: '👍', label: '좋아요' },
  thumbsDown: { glyph: '👎', label: '별로예요' },
  clap: { glyph: '👏', label: '박수' },
  party: { glyph: '🎉', label: '빵빠레' },
  heart: { glyph: '❤️', label: '하트' },
  laugh: { glyph: '😂', label: '웃음' },
  surprised: { glyph: '😮', label: '놀람' },
  thinking: { glyph: '🤔', label: '고민 중' },
  sad: { glyph: '😢', label: '슬픔' },
  nod: { glyph: '🙆', label: '끄덕' },
};

type IconProps = { readonly className?: string };

const base = (className?: string) => ({
  className,
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export function MicIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <rect
        x="9"
        y="2"
        width="6"
        height="12"
        rx="3"
      />
      <path d="M5 10a7 7 0 0 0 14 0M12 19v3" />
    </svg>
  );
}

export function MicOffIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M9 9v-4a3 3 0 0 1 5.5-1.5M15 9.3V4M5 10a7 7 0 0 0 10.7 6M19 10a7 7 0 0 1-.3 2M12 19v3" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

export function VideoIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <rect
        x="2"
        y="6"
        width="13"
        height="12"
        rx="2"
      />
      <path d="M22 8l-7 4 7 4V8z" />
    </svg>
  );
}

export function VideoOffIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10" />
      <path d="M1 1l22 22" />
    </svg>
  );
}

export function ScreenShareIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <rect
        x="2"
        y="3"
        width="20"
        height="14"
        rx="2"
      />
      <path d="M8 21h8M12 17v4M12 7v5M9.5 9.5 12 7l2.5 2.5" />
    </svg>
  );
}

export function ChatIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z" />
    </svg>
  );
}

export function UserPlusIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle
        cx="9"
        cy="8"
        r="3"
      />
      <path d="M3 21v-2a6 6 0 0 1 12 0v2M19 8v6M16 11h6" />
    </svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export function LeaveIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  );
}

export function EndCallIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M3 10.5c5.5-4 12-4 18 0v3l-3.5.5-.7-2.6a13 13 0 0 0-9.6 0L6.5 14 3 13.5z" />
    </svg>
  );
}

export function LinkIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function ReactionIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle
        cx="12"
        cy="12"
        r="9"
      />
      <path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
    </svg>
  );
}

export function ZoomInIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle
        cx="11"
        cy="11"
        r="7"
      />
      <path d="M21 21l-4.35-4.35M11 8v6M8 11h6" />
    </svg>
  );
}

export function ZoomOutIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle
        cx="11"
        cy="11"
        r="7"
      />
      <path d="M21 21l-4.35-4.35M8 11h6" />
    </svg>
  );
}

export function FullscreenIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

export function ReportProblemIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle
        cx="12"
        cy="12"
        r="10"
      />
      <path d="M12 7v6M12 17h.01" />
    </svg>
  );
}

export function SettingsIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <circle
        cx="12"
        cy="12"
        r="3"
      />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export function FullscreenExitIcon({ className }: IconProps) {
  return (
    <svg {...base(className)}>
      <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
    </svg>
  );
}
