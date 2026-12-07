import type { ReactNode } from 'react';

const OPENING_BRACKETS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** 문장 끝 구두점과 URL 바깥의 닫는 괄호만 떼고, URL 내부의 괄호는 보존한다. */
function trimUrlEnd(candidate: string): string {
  const balance: Record<string, number> = { '(': 0, '[': 0, '{': 0 };
  for (const char of candidate) {
    if (Object.hasOwn(balance, char)) balance[char] += 1;
    else if (Object.hasOwn(OPENING_BRACKETS, char)) balance[OPENING_BRACKETS[char]] -= 1;
  }

  let end = candidate.length;
  while (end > 0) {
    const char = candidate[end - 1];
    if (/[.,!?;:。，！？；：]/u.test(char)) {
      end -= 1;
    } else if (Object.hasOwn(OPENING_BRACKETS, char) && balance[OPENING_BRACKETS[char]] < 0) {
      balance[OPENING_BRACKETS[char]] += 1;
      end -= 1;
    } else {
      break;
    }
  }
  return candidate.slice(0, end);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** 메시지 원문은 유지하고 HTTP(S) URL만 클릭 가능한 링크로 표시한다. */
export function ChatMessageText({ text }: { readonly text: string }) {
  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"'`“”‘’]+/gi)) {
    const href = trimUrlEnd(match[0]);
    if (!isHttpUrl(href)) continue;

    parts.push(text.slice(cursor, match.index));
    parts.push(
      <a
        key={match.index}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title="새 탭에서 열기"
        className="break-all rounded-sm text-inherit underline underline-offset-2 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
      >
        {href}
      </a>,
    );
    cursor = match.index + href.length;
  }

  parts.push(text.slice(cursor));
  return <>{parts}</>;
}
