export class ObjectPool<T> {
  private readonly freeList: T[] = [];
  private readonly factory: () => T;
  private readonly resetFn?: (item: T) => void;

  constructor(factory: () => T, initialSize = 0, resetFn?: (item: T) => void) {
    this.factory = factory;
    this.resetFn = resetFn;
    for (let i = 0; i < initialSize; i++) {
      this.freeList.push(this.factory());
    }
  }

  acquire(): T {
    const item = this.freeList.pop() ?? this.factory();
    if (this.resetFn) {
      this.resetFn(item);
    }
    return item;
  }

  release(item: T): void {
    this.freeList.push(item);
  }

  get availableCount(): number {
    return this.freeList.length;
  }
}
