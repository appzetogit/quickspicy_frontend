/**
 * A small, faithful re-implementation of the parts of Riverpod 3 the Flutter
 * app used, so every provider / notifier / view-model ports 1:1.
 *
 *   Dart                                   TypeScript
 *   ----                                   ----------
 *   Provider<T>((ref) => ...)              Provider<T>((ref) => ...)
 *   FutureProvider<T>((ref) async => ...)  FutureProvider<T>(async (ref) => ...)
 *   FutureProvider.family<T, A>(...)       FutureProvider.family<T, A>(async (ref, a) => ...)
 *   StreamProvider<T>(...)                 StreamProvider<T>((ref) => stream | asyncIterable)
 *   NotifierProvider<N, T>(N.new)          NotifierProvider<N, T>(() => new N())
 *   AsyncNotifierProvider<N, T>(N.new)     AsyncNotifierProvider<N, T>(() => new N())
 *   .autoDispose                           .autoDispose
 *   ref.watch / read / listen / invalidate same names on `ref`
 *   ref.watch(p) in a widget               useWatch(p)
 *   ref.read(p.notifier) in a widget       read(p.notifier)  /  useRead()(p.notifier)
 *   ref.listen(p, cb) in a widget          useListen(p, cb)
 *   p.select((s) => s.x)                   p.select((s) => s.x)
 *   ref.read(p.future)                     ref.read(p.future)
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

// ---------------------------------------------------------------------------
// AsyncValue
// ---------------------------------------------------------------------------

export abstract class AsyncValue<T> {
  abstract readonly kind: 'data' | 'loading' | 'error';
  protected constructor(
    protected readonly _value: T | undefined,
    readonly hasValue: boolean,
    readonly error: unknown = undefined,
    readonly stackTrace: unknown = undefined,
  ) {}

  /** The value, or the previous value while loading / on error, else undefined. */
  get value(): T | undefined {
    return this._value;
  }
  get valueOrNull(): T | null {
    return this.hasValue ? (this._value as T) : null;
  }
  get requireValue(): T {
    if (this.hasValue) return this._value as T;
    if (this.kind === 'error') throw this.error;
    throw new Error('AsyncValue has no value yet');
  }
  get isLoading(): boolean {
    return this.kind === 'loading';
  }
  get hasError(): boolean {
    return this.kind === 'error';
  }
  get isRefreshing(): boolean {
    return this.kind === 'loading' && this.hasValue;
  }
  get isReloading(): boolean {
    return this.isRefreshing;
  }

  when<R>(cb: {
    data: (value: T) => R;
    loading: () => R;
    error: (error: unknown, stackTrace?: unknown) => R;
    skipLoadingOnRefresh?: boolean;
    skipLoadingOnReload?: boolean;
    skipError?: boolean;
  }): R {
    const skipRefresh = cb.skipLoadingOnRefresh ?? true;
    if (this.kind === 'loading') {
      if (skipRefresh && this.hasValue) return cb.data(this._value as T);
      return cb.loading();
    }
    if (this.kind === 'error') {
      if (cb.skipError && this.hasValue) return cb.data(this._value as T);
      return cb.error(this.error, this.stackTrace);
    }
    return cb.data(this._value as T);
  }

  maybeWhen<R>(cb: {
    data?: (value: T) => R;
    loading?: () => R;
    error?: (error: unknown, stackTrace?: unknown) => R;
    orElse: () => R;
  }): R {
    return this.when({
      data: (v) => (cb.data ? cb.data(v) : cb.orElse()),
      loading: () => (cb.loading ? cb.loading() : cb.orElse()),
      error: (e, s) => (cb.error ? cb.error(e, s) : cb.orElse()),
    });
  }

  whenData<R>(fn: (value: T) => R): AsyncValue<R> {
    if (this.kind === 'data') return new AsyncData(fn(this._value as T));
    if (this.kind === 'loading') {
      return this.hasValue ? AsyncLoading.withPrevious<R>(fn(this._value as T)) : new AsyncLoading<R>();
    }
    return new AsyncError<R>(this.error, this.stackTrace);
  }

  static data<T>(v: T): AsyncValue<T> {
    return new AsyncData(v);
  }
  static loading<T>(): AsyncValue<T> {
    return new AsyncLoading<T>();
  }
  static error<T>(e: unknown, st?: unknown): AsyncValue<T> {
    return new AsyncError<T>(e, st);
  }
  /** Runs [fn], wrapping the result / thrown error. */
  static async guard<T>(fn: () => Promise<T>): Promise<AsyncValue<T>> {
    try {
      return new AsyncData(await fn());
    } catch (e) {
      return new AsyncError<T>(e);
    }
  }

  /** Keeps [previous]'s value on a loading / error state (Riverpod's copyWithPrevious). */
  copyWithPrevious(previous: AsyncValue<T> | undefined): AsyncValue<T> {
    if (!previous || !previous.hasValue || this.kind === 'data') return this;
    if (this.kind === 'loading') return AsyncLoading.withPrevious(previous._value as T);
    return AsyncError.withPrevious(this.error, this.stackTrace, previous._value as T);
  }
}

export class AsyncData<T> extends AsyncValue<T> {
  readonly kind = 'data' as const;
  constructor(value: T) {
    super(value, true);
  }
  override get value(): T {
    return this._value as T;
  }
}

export class AsyncLoading<T> extends AsyncValue<T> {
  readonly kind = 'loading' as const;
  constructor() {
    super(undefined, false);
  }
  static withPrevious<T>(previous: T): AsyncLoading<T> {
    const l = new AsyncLoading<T>();
    (l as any)._value = previous;
    (l as any).hasValue = true;
    return l;
  }
}

export class AsyncError<T> extends AsyncValue<T> {
  readonly kind = 'error' as const;
  constructor(error: unknown, stackTrace?: unknown) {
    super(undefined, false, error, stackTrace);
  }
  static withPrevious<T>(error: unknown, st: unknown, previous: T): AsyncError<T> {
    const e = new AsyncError<T>(error, st);
    (e as any)._value = previous;
    (e as any).hasValue = true;
    return e;
  }
}

// ---------------------------------------------------------------------------
// Minimal Stream (Dart Stream / StreamController replacement)
// ---------------------------------------------------------------------------

export interface StreamSubscription {
  cancel(): void;
}

export interface Stream<T> {
  listen(
    onData: (value: T) => void,
    opts?: { onError?: (e: unknown) => void; onDone?: () => void },
  ): StreamSubscription;
}

/** Broadcast StreamController. `controller.stream.listen(...)`, `controller.add(v)`. */
export class StreamController<T> {
  private listeners = new Set<{
    onData: (v: T) => void;
    onError?: (e: unknown) => void;
    onDone?: () => void;
  }>();
  private closed = false;

  readonly stream: Stream<T> = {
    listen: (onData, opts) => {
      const l = { onData, onError: opts?.onError, onDone: opts?.onDone };
      this.listeners.add(l);
      return { cancel: () => this.listeners.delete(l) };
    },
  };

  get isClosed() {
    return this.closed;
  }
  get hasListener() {
    return this.listeners.size > 0;
  }
  add(value: T) {
    if (this.closed) return;
    for (const l of [...this.listeners]) l.onData(value);
  }
  addError(e: unknown) {
    if (this.closed) return;
    for (const l of [...this.listeners]) l.onError?.(e);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const l of [...this.listeners]) l.onDone?.();
    this.listeners.clear();
  }
}

/** Wraps an async iterable (Dart `async*`) as a [Stream]. */
export function streamFromAsyncIterable<T>(it: AsyncIterable<T>): Stream<T> {
  return {
    listen(onData, opts) {
      let cancelled = false;
      (async () => {
        try {
          for await (const v of it) {
            if (cancelled) break;
            onData(v);
          }
          if (!cancelled) opts?.onDone?.();
        } catch (e) {
          if (!cancelled) opts?.onError?.(e);
        }
      })();
      return {
        cancel: () => {
          cancelled = true;
          const anyIt = it as any;
          if (typeof anyIt.return === 'function') anyIt.return();
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

let _nextId = 0;

export type ProviderListenable<T> =
  | ProviderBase<T>
  | NotifierListenable<any>
  | FutureListenable<any>
  | Selector<any, T>;

type AnyProvider = ProviderBase<any> | Family<any, any>;

export interface Ref {
  watch<N>(p: NotifierListenable<N>): N;
  watch<T>(p: FutureListenable<T>): Promise<T>;
  watch<T>(p: ProviderListenable<T>): T;
  read<N>(p: NotifierListenable<N>): N;
  read<T>(p: FutureListenable<T>): Promise<T>;
  read<T>(p: ProviderListenable<T>): T;
  listen<T>(
    p: ProviderListenable<T>,
    cb: (previous: T | undefined, next: T) => void,
    opts?: { fireImmediately?: boolean },
  ): () => void;
  invalidate(p: AnyProvider): void;
  invalidateSelf(): void;
  refresh<T>(p: ProviderBase<T>): T;
  onDispose(cb: () => void): void;
  readonly mounted: boolean;
}

export abstract class ProviderBase<T> {
  readonly _id = _nextId++;
  _autoDispose = false;
  _family?: Family<any, any>;
  _familyKey?: string;
  constructor(public name?: string) {}
  abstract _createElement(c: ProviderContainer): ProviderElement<T>;

  select<R>(selector: (value: T) => R): Selector<T, R> {
    return new Selector(this, selector);
  }
}

export class Selector<T, R> {
  constructor(
    readonly provider: ProviderBase<T>,
    readonly selector: (value: T) => R,
  ) {}
}

export class NotifierListenable<N> {
  constructor(readonly provider: ProviderBase<any>) {}
  readonly _notifier = true as const;
  /** phantom */
  readonly _n?: N;
}

export class FutureListenable<T> {
  constructor(readonly provider: ProviderBase<AsyncValue<T>>) {}
  readonly _future = true as const;
}

// ---- Element -----------------------------------------------------------

type Sub<T> = (prev: T | undefined, next: T) => void;

abstract class ProviderElement<T> {
  state!: T;
  built = false;
  dirty = false;
  disposed = false;
  subscribers = new Set<Sub<T>>();
  private depUnsubs: Array<() => void> = [];
  private disposeCbs: Array<() => void> = [];
  protected building = false;
  private scheduled = false;
  private generation = 0;

  constructor(
    readonly provider: ProviderBase<T>,
    readonly container: ProviderContainer,
  ) {}

  protected abstract performBuild(ref: Ref): void;

  read(): T {
    this.ensureBuilt();
    return this.state;
  }

  ensureBuilt() {
    if (!this.built || this.dirty) this.rebuild();
  }

  rebuild() {
    this.runDisposers();
    this.dirty = false;
    this.built = true;
    const gen = ++this.generation;
    const ref = this.makeRef(gen);
    this.building = true;
    try {
      this.performBuild(ref);
    } finally {
      this.building = false;
    }
  }

  protected isCurrent(gen: number) {
    return gen === this.generation && !this.disposed;
  }

  private makeRef(gen: number): Ref {
    const self = this;
    return {
      watch(p: ProviderListenable<any>): any {
        const unsub = self.container._subscribe(p, () => self.markNeedsRebuild(), false);
        self.depUnsubs.push(unsub);
        return self.container.read(p);
      },
      read(p: ProviderListenable<any>): any {
        return self.container.read(p);
      },
      listen<R>(p: ProviderListenable<R>, cb: Sub<R>, opts?: { fireImmediately?: boolean }) {
        const unsub = self.container.listen(p, cb, opts);
        self.depUnsubs.push(unsub);
        return unsub;
      },
      invalidate(p: AnyProvider) {
        self.container.invalidate(p);
      },
      invalidateSelf() {
        self.markNeedsRebuild();
      },
      refresh<R>(p: ProviderBase<R>): R {
        self.container.invalidate(p);
        return self.container.read(p);
      },
      onDispose(cb: () => void) {
        self.disposeCbs.push(cb);
      },
      get mounted() {
        return self.isCurrent(gen);
      },
    };
  }

  private runDisposers() {
    const unsubs = this.depUnsubs;
    this.depUnsubs = [];
    unsubs.forEach((u) => u());
    const cbs = this.disposeCbs;
    this.disposeCbs = [];
    cbs.forEach((cb) => {
      try {
        cb();
      } catch (e) {
        console.warn('[riverpod] onDispose threw', e);
      }
    });
  }

  markNeedsRebuild() {
    if (this.disposed) return;
    this.dirty = true;
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.disposed || !this.dirty) return;
      if (this.subscribers.size > 0) {
        const prev = this.state;
        this.rebuild();
        if (prev !== this.state) this.notify(prev, this.state);
      }
    });
  }

  setState(next: T) {
    const prev = this.state;
    this.state = next;
    if (!this.building && prev !== next) this.notify(prev, next);
  }

  notify(prev: T | undefined, next: T) {
    for (const s of [...this.subscribers]) {
      try {
        s(prev, next);
      } catch (e) {
        console.warn('[riverpod] listener threw', e);
      }
    }
  }

  addSubscriber(s: Sub<T>) {
    this.subscribers.add(s);
    return () => {
      this.subscribers.delete(s);
      if (this.provider._autoDispose && this.subscribers.size === 0) {
        setTimeout(() => {
          if (this.subscribers.size === 0) this.container._disposeElement(this);
        }, 0);
      }
    };
  }

  dispose() {
    this.disposed = true;
    this.runDisposers();
    this.onDisposed();
  }

  protected onDisposed() {}
}

// ---- Provider<T> ---------------------------------------------------------

class SyncElement<T> extends ProviderElement<T> {
  constructor(
    p: ProviderBase<T>,
    c: ProviderContainer,
    private create: (ref: Ref) => T,
  ) {
    super(p, c);
  }
  protected performBuild(ref: Ref) {
    this.setState(this.create(ref));
  }
}

export class ProviderClass<T> extends ProviderBase<T> {
  constructor(
    readonly create: (ref: Ref) => T,
    name?: string,
  ) {
    super(name);
  }
  overrideWith(create: (ref: Ref) => T): Override {
    return { provider: this, replacement: new ProviderClass<T>(create) };
  }
  overrideWithValue(value: T): Override {
    return { provider: this, replacement: new ProviderClass<T>(() => value) };
  }
  _createElement(c: ProviderContainer): ProviderElement<T> {
    return new SyncElement(this, c, this.create);
  }
}

// ---- Async element (FutureProvider / AsyncNotifier / StreamProvider) ------

abstract class AsyncElement<T> extends ProviderElement<AsyncValue<T>> {
  private pending?: { resolve: (v: T) => void; reject: (e: unknown) => void; promise: Promise<T> };

  /** Promise for the *next* settled value (data or error). */
  future(): Promise<T> {
    this.ensureBuilt();
    const s = this.state;
    if (s && s.kind === 'data') return Promise.resolve(s.value as T);
    if (s && s.kind === 'error') return Promise.reject(s.error);
    if (!this.pending) {
      let resolve!: (v: T) => void;
      let reject!: (e: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      promise.catch(() => {});
      this.pending = { resolve, reject, promise };
    }
    return this.pending.promise;
  }

  protected beginLoading() {
    const prev = this.state;
    this.setState(new AsyncLoading<T>().copyWithPrevious(prev));
  }

  override setState(next: AsyncValue<T>) {
    super.setState(next);
    if (next.kind !== 'loading' && this.pending) {
      const p = this.pending;
      this.pending = undefined;
      if (next.kind === 'data') p.resolve(next.value as T);
      else p.reject(next.error);
    }
  }

  protected settle(gen: number, promise: Promise<T>) {
    promise.then(
      (v) => {
        if (this.isCurrent(gen)) this.setState(new AsyncData(v));
      },
      (e) => {
        if (this.isCurrent(gen)) {
          console.warn(`[riverpod] ${this.provider.name ?? 'provider'} failed`, e);
          this.setState(new AsyncError<T>(e).copyWithPrevious(this.state));
        }
      },
    );
  }

  protected currentGen() {
    return (this as any).generation as number;
  }
}

class FutureElement<T> extends AsyncElement<T> {
  constructor(
    p: ProviderBase<AsyncValue<T>>,
    c: ProviderContainer,
    private create: (ref: Ref) => Promise<T> | T,
  ) {
    super(p, c);
  }
  protected performBuild(ref: Ref) {
    this.beginLoading();
    let result: Promise<T>;
    try {
      result = Promise.resolve(this.create(ref));
    } catch (e) {
      result = Promise.reject(e);
    }
    this.settle(this.currentGen(), result);
  }
}

export class FutureProviderClass<T> extends ProviderBase<AsyncValue<T>> {
  constructor(
    readonly create: (ref: Ref) => Promise<T> | T,
    name?: string,
  ) {
    super(name);
  }
  get future() {
    return new FutureListenable<T>(this);
  }
  _createElement(c: ProviderContainer): ProviderElement<AsyncValue<T>> {
    return new FutureElement<T>(this, c, this.create);
  }
}

class StreamElement<T> extends AsyncElement<T> {
  constructor(
    p: ProviderBase<AsyncValue<T>>,
    c: ProviderContainer,
    private create: (ref: Ref) => Stream<T> | AsyncIterable<T>,
  ) {
    super(p, c);
  }
  protected performBuild(ref: Ref) {
    this.beginLoading();
    const gen = this.currentGen();
    const src = this.create(ref);
    const stream: Stream<T> =
      typeof (src as any).listen === 'function'
        ? (src as Stream<T>)
        : streamFromAsyncIterable(src as AsyncIterable<T>);
    const sub = stream.listen(
      (v) => {
        if (this.isCurrent(gen)) this.setState(new AsyncData(v));
      },
      {
        onError: (e) => {
          if (this.isCurrent(gen)) this.setState(new AsyncError<T>(e).copyWithPrevious(this.state));
        },
      },
    );
    ref.onDispose(() => sub.cancel());
  }
}

export class StreamProviderClass<T> extends ProviderBase<AsyncValue<T>> {
  constructor(
    readonly create: (ref: Ref) => Stream<T> | AsyncIterable<T>,
    name?: string,
  ) {
    super(name);
  }
  get future() {
    return new FutureListenable<T>(this);
  }
  _createElement(c: ProviderContainer): ProviderElement<AsyncValue<T>> {
    return new StreamElement<T>(this, c, this.create);
  }
}

// ---- Notifiers ---------------------------------------------------------

export abstract class Notifier<T> {
  /** @internal */ _element!: NotifierElement<T>;
  /** @internal */ _ref!: Ref;
  get ref(): Ref {
    return this._ref;
  }
  abstract build(): T;
  get state(): T {
    return this._element.state;
  }
  set state(v: T) {
    // Riverpod 3: a notifier replaced by a rebuild no longer owns the state.
    if (this._element.notifier !== this) return;
    this._element.setState(v);
  }
  /** Riverpod's `stateOrNull`. */
  get stateOrNull(): T | undefined {
    return this._element.built ? this._element.state : undefined;
  }
  /** Notifier.updateShouldNotify — override to customise. */
  updateShouldNotify(previous: T, next: T): boolean {
    return previous !== next;
  }
}

class NotifierElement<T> extends ProviderElement<T> {
  notifier?: Notifier<T>;
  constructor(
    p: ProviderBase<T>,
    c: ProviderContainer,
    private factory: () => Notifier<T>,
  ) {
    super(p, c);
  }
  getNotifier(): Notifier<T> {
    this.ensureBuilt();
    return this.notifier!;
  }
  protected performBuild(ref: Ref) {
    // Riverpod 3 recreates the Notifier instance on every (re)build.
    this.notifier = this.factory();
    this.notifier._element = this;
    this.notifier._ref = ref;
    this.setState(this.notifier.build());
  }
  override setState(next: T) {
    const prev = this.state;
    if (this.built && prev !== undefined && this.notifier && !this.notifier.updateShouldNotify(prev, next)) {
      this.state = next;
      return;
    }
    super.setState(next);
  }
}

export class NotifierProviderClass<N extends Notifier<T>, T> extends ProviderBase<T> {
  constructor(
    readonly factory: () => N,
    name?: string,
  ) {
    super(name);
  }
  get notifier(): NotifierListenable<N> {
    return new NotifierListenable<N>(this);
  }
  /** `p.overrideWith(() => new N(...))` for ProviderScope overrides. */
  overrideWith(factory: () => N): Override {
    return { provider: this, replacement: new NotifierProviderClass<N, T>(factory) };
  }
  _createElement(c: ProviderContainer): ProviderElement<T> {
    return new NotifierElement<T>(this, c, this.factory);
  }
}

export abstract class AsyncNotifier<T> {
  /** @internal */ _element!: AsyncNotifierElement<T>;
  /** @internal */ _ref!: Ref;
  get ref(): Ref {
    return this._ref;
  }
  abstract build(): Promise<T> | T;
  get state(): AsyncValue<T> {
    return this._element.state;
  }
  set state(v: AsyncValue<T>) {
    if (this._element.notifier !== this) return;
    this._element.setState(v);
  }
  get future(): Promise<T> {
    return this._element.future();
  }
  /** Riverpod's AsyncNotifier.update. */
  async update(cb: (value: T) => Promise<T> | T, opts?: { onError?: (e: unknown) => Promise<T> | T }): Promise<T> {
    try {
      const v = await this.future;
      const next = await cb(v);
      this.state = new AsyncData(next);
      return next;
    } catch (e) {
      if (opts?.onError) {
        const next = await opts.onError(e);
        this.state = new AsyncData(next);
        return next;
      }
      this.state = new AsyncError<T>(e).copyWithPrevious(this.state);
      throw e;
    }
  }
}

class AsyncNotifierElement<T> extends AsyncElement<T> {
  notifier?: AsyncNotifier<T>;
  constructor(
    p: ProviderBase<AsyncValue<T>>,
    c: ProviderContainer,
    private factory: () => AsyncNotifier<T>,
  ) {
    super(p, c);
  }
  getNotifier(): AsyncNotifier<T> {
    this.ensureBuilt();
    return this.notifier!;
  }
  protected performBuild(ref: Ref) {
    // Riverpod 3 recreates the Notifier instance on every (re)build.
    this.notifier = this.factory();
    this.notifier._element = this;
    this.notifier._ref = ref;
    this.beginLoading();
    let result: Promise<T>;
    try {
      result = Promise.resolve(this.notifier.build());
    } catch (e) {
      result = Promise.reject(e);
    }
    this.settle(this.currentGen(), result);
  }
}

export class AsyncNotifierProviderClass<N extends AsyncNotifier<T>, T> extends ProviderBase<AsyncValue<T>> {
  constructor(
    readonly factory: () => N,
    name?: string,
  ) {
    super(name);
  }
  get notifier(): NotifierListenable<N> {
    return new NotifierListenable<N>(this);
  }
  get future() {
    return new FutureListenable<T>(this);
  }
  overrideWith(factory: () => N): Override {
    return { provider: this, replacement: new AsyncNotifierProviderClass<N, T>(factory) };
  }
  _createElement(c: ProviderContainer): ProviderElement<AsyncValue<T>> {
    return new AsyncNotifierElement<T>(this, c, this.factory);
  }
}

// ---- Families ------------------------------------------------------------

function familyKey(arg: unknown): string {
  if (arg === null || arg === undefined) return String(arg);
  if (typeof arg !== 'object') return `${typeof arg}:${String(arg)}`;
  const sort = (v: any): any =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === 'object'
        ? Object.keys(v)
            .sort()
            .reduce((o: any, k) => ((o[k] = sort(v[k])), o), {})
        : v;
  return JSON.stringify(sort(arg));
}

export interface Family<P extends ProviderBase<any>, A> {
  (arg: A): P;
  readonly _isFamily: true;
  readonly _members: Map<string, P>;
}

function makeFamily<P extends ProviderBase<any>, A>(build: (arg: A) => P, autoDispose: boolean): Family<P, A> {
  const members = new Map<string, P>();
  const fam = ((arg: A) => {
    const key = familyKey(arg);
    let p = members.get(key);
    if (!p) {
      p = build(arg);
      p._autoDispose = autoDispose;
      p._family = fam as any;
      p._familyKey = key;
      members.set(key, p);
    }
    return p;
  }) as Family<P, A>;
  (fam as any)._isFamily = true;
  (fam as any)._members = members;
  return fam;
}

// ---- Public factories (callable like Riverpod's) ----------------------------

type ProviderFactory = {
  <T>(create: (ref: Ref) => T, opts?: { name?: string }): ProviderClass<T>;
  family<T, A>(create: (ref: Ref, arg: A) => T): Family<ProviderClass<T>, A>;
  autoDispose: {
    <T>(create: (ref: Ref) => T): ProviderClass<T>;
    family<T, A>(create: (ref: Ref, arg: A) => T): Family<ProviderClass<T>, A>;
  };
};

export const Provider: ProviderFactory = Object.assign(
  <T>(create: (ref: Ref) => T, opts?: { name?: string }) => new ProviderClass<T>(create, opts?.name),
  {
    family: <T, A>(create: (ref: Ref, arg: A) => T) =>
      makeFamily((a: A) => new ProviderClass<T>((ref) => create(ref, a)), false),
    autoDispose: Object.assign(
      <T>(create: (ref: Ref) => T) => {
        const p = new ProviderClass<T>(create);
        p._autoDispose = true;
        return p;
      },
      {
        family: <T, A>(create: (ref: Ref, arg: A) => T) =>
          makeFamily((a: A) => new ProviderClass<T>((ref) => create(ref, a)), true),
      },
    ),
  },
);

type FutureFactory = {
  <T>(create: (ref: Ref) => Promise<T> | T, opts?: { name?: string }): FutureProviderClass<T>;
  family<T, A>(create: (ref: Ref, arg: A) => Promise<T> | T): Family<FutureProviderClass<T>, A>;
  autoDispose: {
    <T>(create: (ref: Ref) => Promise<T> | T): FutureProviderClass<T>;
    family<T, A>(create: (ref: Ref, arg: A) => Promise<T> | T): Family<FutureProviderClass<T>, A>;
  };
};

export const FutureProvider: FutureFactory = Object.assign(
  <T>(create: (ref: Ref) => Promise<T> | T, opts?: { name?: string }) =>
    new FutureProviderClass<T>(create, opts?.name),
  {
    family: <T, A>(create: (ref: Ref, arg: A) => Promise<T> | T) =>
      makeFamily((a: A) => new FutureProviderClass<T>((ref) => create(ref, a)), false),
    autoDispose: Object.assign(
      <T>(create: (ref: Ref) => Promise<T> | T) => {
        const p = new FutureProviderClass<T>(create);
        p._autoDispose = true;
        return p;
      },
      {
        family: <T, A>(create: (ref: Ref, arg: A) => Promise<T> | T) =>
          makeFamily((a: A) => new FutureProviderClass<T>((ref) => create(ref, a)), true),
      },
    ),
  },
);

type StreamSource<T> = Stream<T> | AsyncIterable<T>;
type StreamFactory = {
  <T>(create: (ref: Ref) => StreamSource<T>): StreamProviderClass<T>;
  family<T, A>(create: (ref: Ref, arg: A) => StreamSource<T>): Family<StreamProviderClass<T>, A>;
  autoDispose: {
    <T>(create: (ref: Ref) => StreamSource<T>): StreamProviderClass<T>;
    family<T, A>(create: (ref: Ref, arg: A) => StreamSource<T>): Family<StreamProviderClass<T>, A>;
  };
};

export const StreamProvider: StreamFactory = Object.assign(
  <T>(create: (ref: Ref) => StreamSource<T>) => new StreamProviderClass<T>(create),
  {
    family: <T, A>(create: (ref: Ref, arg: A) => StreamSource<T>) =>
      makeFamily((a: A) => new StreamProviderClass<T>((ref) => create(ref, a)), false),
    autoDispose: Object.assign(
      <T>(create: (ref: Ref) => StreamSource<T>) => {
        const p = new StreamProviderClass<T>(create);
        p._autoDispose = true;
        return p;
      },
      {
        family: <T, A>(create: (ref: Ref, arg: A) => StreamSource<T>) =>
          makeFamily((a: A) => new StreamProviderClass<T>((ref) => create(ref, a)), true),
      },
    ),
  },
);

type NotifierFactory = {
  <N extends Notifier<T>, T>(factory: () => N): NotifierProviderClass<N, T>;
  family<N extends Notifier<T>, T, A>(factory: (arg: A) => N): Family<NotifierProviderClass<N, T>, A>;
  autoDispose: {
    <N extends Notifier<T>, T>(factory: () => N): NotifierProviderClass<N, T>;
    family<N extends Notifier<T>, T, A>(factory: (arg: A) => N): Family<NotifierProviderClass<N, T>, A>;
  };
};

export const NotifierProvider: NotifierFactory = Object.assign(
  <N extends Notifier<T>, T>(factory: () => N) => new NotifierProviderClass<N, T>(factory),
  {
    family: <N extends Notifier<T>, T, A>(factory: (arg: A) => N) =>
      makeFamily((a: A) => new NotifierProviderClass<N, T>(() => factory(a)), false),
    autoDispose: Object.assign(
      <N extends Notifier<T>, T>(factory: () => N) => {
        const p = new NotifierProviderClass<N, T>(factory);
        p._autoDispose = true;
        return p;
      },
      {
        family: <N extends Notifier<T>, T, A>(factory: (arg: A) => N) =>
          makeFamily((a: A) => new NotifierProviderClass<N, T>(() => factory(a)), true),
      },
    ),
  },
);

type AsyncNotifierFactory = {
  <N extends AsyncNotifier<T>, T>(factory: () => N): AsyncNotifierProviderClass<N, T>;
  family<N extends AsyncNotifier<T>, T, A>(factory: (arg: A) => N): Family<AsyncNotifierProviderClass<N, T>, A>;
  autoDispose: {
    <N extends AsyncNotifier<T>, T>(factory: () => N): AsyncNotifierProviderClass<N, T>;
    family<N extends AsyncNotifier<T>, T, A>(
      factory: (arg: A) => N,
    ): Family<AsyncNotifierProviderClass<N, T>, A>;
  };
};

export const AsyncNotifierProvider: AsyncNotifierFactory = Object.assign(
  <N extends AsyncNotifier<T>, T>(factory: () => N) => new AsyncNotifierProviderClass<N, T>(factory),
  {
    family: <N extends AsyncNotifier<T>, T, A>(factory: (arg: A) => N) =>
      makeFamily((a: A) => new AsyncNotifierProviderClass<N, T>(() => factory(a)), false),
    autoDispose: Object.assign(
      <N extends AsyncNotifier<T>, T>(factory: () => N) => {
        const p = new AsyncNotifierProviderClass<N, T>(factory);
        p._autoDispose = true;
        return p;
      },
      {
        family: <N extends AsyncNotifier<T>, T, A>(factory: (arg: A) => N) =>
          makeFamily((a: A) => new AsyncNotifierProviderClass<N, T>(() => factory(a)), true),
      },
    ),
  },
);

// ---------------------------------------------------------------------------
// Container
// ---------------------------------------------------------------------------

export interface Override {
  provider: ProviderBase<any>;
  replacement: ProviderBase<any>;
}

export class ProviderContainer {
  private elements = new Map<ProviderBase<any>, ProviderElement<any>>();
  private overrides = new Map<ProviderBase<any>, ProviderBase<any>>();

  constructor(
    readonly parent?: ProviderContainer,
    overrides: Override[] = [],
  ) {
    overrides.forEach((o) => this.overrides.set(o.provider, o.replacement));
  }

  dispose() {
    for (const el of this.elements.values()) el.dispose();
    this.elements.clear();
  }

  _element<T>(p: ProviderBase<T>): ProviderElement<T> {
    if (this.parent && !this.overrides.has(p) && !this.elements.has(p)) return this.parent._element(p);
    let el = this.elements.get(p);
    if (!el) {
      const source = this.overrides.get(p) ?? p;
      el = source._createElement(this);
      // Keep identity of the requested provider for families / invalidation.
      (el as any).provider = p;
      this.elements.set(p, el);
    }
    return el as ProviderElement<T>;
  }

  _disposeElement(el: ProviderElement<any>) {
    if (this.elements.get(el.provider) === el) {
      this.elements.delete(el.provider);
      el.dispose();
    }
  }

  read<N>(p: NotifierListenable<N>): N;
  read<T>(p: FutureListenable<T>): Promise<T>;
  read<T>(p: ProviderListenable<T>): T;
  read(p: ProviderListenable<any>): any {
    if (p instanceof Selector) return p.selector(this.read(p.provider));
    if (p instanceof NotifierListenable) {
      const el = this._element(p.provider) as any;
      return el.getNotifier();
    }
    if (p instanceof FutureListenable) {
      const el = this._element(p.provider) as unknown as AsyncElement<any>;
      return el.future();
    }
    return this._element(p as ProviderBase<any>).read();
  }

  /** Low-level subscription without value diffing (used by ref.watch). */
  _subscribe(p: ProviderListenable<any>, onChange: () => void, _fire: boolean): () => void {
    const base =
      p instanceof Selector || p instanceof NotifierListenable || p instanceof FutureListenable
        ? p.provider
        : (p as ProviderBase<any>);
    const el = this._element(base);
    el.ensureBuilt();
    if (p instanceof NotifierListenable) return () => {};
    if (p instanceof Selector) {
      let last = p.selector(el.state);
      return el.addSubscriber((_, next) => {
        const sel = p.selector(next);
        if (!shallowEqual(sel, last)) {
          last = sel;
          onChange();
        }
      });
    }
    return el.addSubscriber(() => onChange());
  }

  listen<T>(
    p: ProviderListenable<T>,
    cb: (previous: T | undefined, next: T) => void,
    opts?: { fireImmediately?: boolean },
  ): () => void {
    let last: T | undefined = this.read(p);
    const unsub = this._subscribe(p, () => {
      const next = this.read(p);
      const prev = last;
      last = next;
      cb(prev, next);
    }, false);
    if (opts?.fireImmediately) cb(undefined, last as T);
    return unsub;
  }

  invalidate(p: AnyProvider) {
    if (typeof p === 'function' && (p as any)._isFamily) {
      for (const member of (p as Family<any, any>)._members.values()) this.invalidate(member);
      return;
    }
    const el = this.elements.get(p as ProviderBase<any>);
    if (el) el.markNeedsRebuild();
    else this.parent?.invalidate(p);
  }

  refresh<T>(p: ProviderBase<T>): T {
    this.invalidate(p);
    const el = this._element(p);
    el.rebuild();
    return el.state;
  }
}

function shallowEqual(a: any, b: any): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  }
  return false;
}

/** The app-wide container (ProviderScope at the root). */
export const container = new ProviderContainer();

/** `ref.read(...)` usable anywhere outside a provider (event handlers, services). */
export function read<N>(p: NotifierListenable<N>): N;
export function read<T>(p: FutureListenable<T>): Promise<T>;
export function read<T>(p: ProviderListenable<T>): T;
export function read(p: ProviderListenable<any>): any {
  return container.read(p);
}

export function invalidate(p: AnyProvider) {
  container.invalidate(p);
}

// ---------------------------------------------------------------------------
// React bindings (ConsumerWidget / ConsumerStatefulWidget replacements)
// ---------------------------------------------------------------------------

const ContainerContext = createContext<ProviderContainer>(container);

/** The nearest ProviderScope's container. */
export function useContainer(): ProviderContainer {
  return useContext(ContainerContext);
}

/**
 * `ProviderScope(overrides: [...], child: ...)` for a subtree.
 * Components under it must use the hooks (useWatch / useRead / useProviderRef),
 * not the global `read`, to see the overrides.
 */
export function ProviderScope({ overrides, children }: { overrides: Override[]; children: React.ReactNode }) {
  const parent = useContainer();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scoped = useMemo(() => new ProviderContainer(parent, overrides), [parent]);
  useEffect(() => () => scoped.dispose(), [scoped]);
  return React.createElement(ContainerContext.Provider, { value: scoped }, children);
}

/** `ref.watch(p)` inside a component. Re-renders when the value changes. */
export function useWatch<N>(p: NotifierListenable<N>): N;
export function useWatch<T>(p: ProviderListenable<T>): T;
export function useWatch(p: ProviderListenable<any>): any {
  const c = useContainer();
  const cache = useRef<{ base: unknown; sel: any } | null>(null);
  const pRef = useRef(p);
  pRef.current = p;
  const subscribe = useCallback(
    (onStoreChange: () => void) => c._subscribe(p, onStoreChange, false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [c, p instanceof Selector ? p.provider : p],
  );
  const getSnapshot = useCallback((): any => {
    const p = pRef.current;
    if (p instanceof Selector) {
      const base = c.read(p.provider);
      if (cache.current && cache.current.base === base) return cache.current.sel;
      const sel = p.selector(base);
      if (cache.current && shallowEqual(cache.current.sel, sel)) {
        cache.current = { base, sel: cache.current.sel };
        return cache.current.sel;
      }
      cache.current = { base, sel };
      return sel;
    }
    return c.read(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, p instanceof Selector ? p.provider : p]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** `ref.read` inside a component (stable function). */
export interface ReadFn {
  <N>(p: NotifierListenable<N>): N;
  <T>(p: FutureListenable<T>): Promise<T>;
  <T>(p: ProviderListenable<T>): T;
}

export function useRead(): ReadFn {
  const c = useContainer();
  return useCallback(((p: ProviderListenable<any>) => c.read(p)) as ReadFn, [c]);
}

/** `ref.listen(p, (prev, next) => ...)` inside a component. */
export function useListen<T>(
  p: ProviderListenable<T>,
  cb: (previous: T | undefined, next: T) => void,
  opts?: { fireImmediately?: boolean },
) {
  const cbRef = useRef(cb);
  cbRef.current = cb;
  const key = p instanceof Selector ? p.provider : p instanceof NotifierListenable ? p.provider : p;
  const c = useContainer();
  useEffect(
    () => c.listen(p, (a, b) => cbRef.current(a, b), opts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [c, key],
  );
}

/** A `WidgetRef`-like object for components: `const ref = useProviderRef();`. */
export function useProviderRef() {
  const c = useContainer();
  return useMemo(
    () => ({
      read: ((p: ProviderListenable<any>) => c.read(p)) as ReadFn,
      invalidate: (p: AnyProvider) => c.invalidate(p),
      refresh: <T,>(p: ProviderBase<T>) => c.refresh(p),
      listen: <T,>(p: ProviderListenable<T>, cb: (prev: T | undefined, next: T) => void) => c.listen(p, cb),
      container: c,
    }),
    [c],
  );
}

export type WidgetRef = ReturnType<typeof useProviderRef>;
