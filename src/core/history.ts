/** Undo and redo. Consecutive changes with the same key (one drag, one slider) count as one step. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private key: string | undefined;
  constructor(public value: T, private limit = 200) {}
  set(value: T, key?: string): T {
    if (!key || key !== this.key) {
      this.past.push(this.value);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.key = key;
    this.future = [];
    return (this.value = value);
  }
  reset(value: T): T {
    this.past = []; this.future = []; this.key = undefined;
    return (this.value = value);
  }
  undo(): T {
    const v = this.past.pop();
    if (v !== undefined) { this.future.push(this.value); this.value = v; this.key = undefined; }
    return this.value;
  }
  redo(): T {
    const v = this.future.pop();
    if (v !== undefined) { this.past.push(this.value); this.value = v; this.key = undefined; }
    return this.value;
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}
