/**
 * 같은 key의 작업을 도착 순서대로 하나씩 실행한다. 문서 전체를 덮어쓰는 저장은
 * 읽기~저장이 겹치면 먼저 끝난 쪽의 변경이 사라진다. 단일 프로세스에서만 유효하다.
 */
export class KeyedMutex {
  private readonly tails = new Map<string, Promise<void>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(key) ?? Promise.resolve()).then(task);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return result;
  }
}
