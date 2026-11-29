import { render, screen } from '@testing-library/react';

import { ChatMessageText } from './ChatMessageText';

describe('ChatMessageText', () => {
  it('일반 텍스트와 여러 HTTP(S) URL의 원문과 순서를 유지한다', () => {
    const text =
      '자료 https://example.com/docs?q=hello&lang=ko#intro 와 http://localhost:3000 확인';
    const { container } = render(<ChatMessageText text={text} />);

    expect(container.textContent).toBe(text);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', 'https://example.com/docs?q=hello&lang=ko#intro');
    expect(links[1]).toHaveAttribute('href', 'http://localhost:3000');
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it.each([
    ['https://example.com', 'https://example.com'],
    ['HTTPS://example.com/한글', 'HTTPS://example.com/한글'],
    ['참고: https://example.com/docs.,!?;:', 'https://example.com/docs'],
    ['(https://example.com/docs).', 'https://example.com/docs'],
    ['[https://example.com/docs]', 'https://example.com/docs'],
    ['{https://example.com/docs}', 'https://example.com/docs'],
    ['“https://example.com/docs”', 'https://example.com/docs'],
    ['https://example.com/wiki/Function_(math)', 'https://example.com/wiki/Function_(math)'],
    ['(https://example.com/wiki/Function_(math)).', 'https://example.com/wiki/Function_(math)'],
    ['https://example.com/?filter[]=one', 'https://example.com/?filter[]=one'],
    ['https://[::1]:3000/docs', 'https://[::1]:3000/docs'],
  ])('문장부호를 구분하고 URL 내부 괄호를 보존한다: %s', (text, href) => {
    const { container } = render(<ChatMessageText text={text} />);

    expect(container.textContent).toBe(text);
    expect(screen.getByRole('link')).toHaveAttribute('href', href);
    expect(screen.getByRole('link')).toHaveTextContent(href);
  });

  it.each([
    '',
    '일반 메시지입니다.',
    'example.com www.example.com',
    'javascript:alert(1) data:text/html,test ftp://example.com',
    'https:// http:// https://[invalid]',
    '<img src=x onerror=alert(1)><script>alert(1)</script>',
  ])('URL이 아닌 문자열은 실행하지 않고 원문으로 표시한다: %s', (text) => {
    const { container } = render(<ChatMessageText text={text} />);

    expect(container.textContent).toBe(text);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container.querySelector('img, script')).toBeNull();
  });

  it('HTML 형태의 문자열 안에서도 텍스트를 이스케이프하고 HTTP(S) 링크만 만든다', () => {
    const text = '<a href="https://example.com" onclick="alert(1)">자료</a>';
    const { container } = render(<ChatMessageText text={text} />);

    expect(container.textContent).toBe(text);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.com');
    expect(screen.getByRole('link')).not.toHaveAttribute('onclick');
  });
});
