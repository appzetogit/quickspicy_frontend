// Port of result.dart + the freezed-generated result.freezed.dart (folded in).

type SuccessHandler<T, R> = (data: T) => R;
type FailureHandler<E, R> = (error: E) => R;

export abstract class Result<T, E> {
  static success<T, E = never>(data: T): Result<T, E> {
    return new _Success<T, E>(data);
  }

  static failure<E, T = never>(error: E): Result<T, E> {
    return new _Failure<T, E>(error);
  }

  /** A `switch`-like method, using callbacks; callbacks receive the raw object. */
  map<RS, RF = RS>(h: { success: (value: _Success<T, E>) => RS; failure: (value: _Failure<T, E>) => RF }): RS | RF {
    if (this instanceof _Success) return h.success(this);
    if (this instanceof _Failure) return h.failure(this);
    throw new Error('Unexpected subclass');
  }

  maybeMap<R>(h: {
    success?: (value: _Success<T, E>) => R;
    failure?: (value: _Failure<T, E>) => R;
    orElse: () => R;
  }): R {
    if (this instanceof _Success && h.success) return h.success(this);
    if (this instanceof _Failure && h.failure) return h.failure(this);
    return h.orElse();
  }

  mapOrNull<R>(h: {
    success?: (value: _Success<T, E>) => R | null;
    failure?: (value: _Failure<T, E>) => R | null;
  }): R | null {
    if (this instanceof _Success) return h.success ? h.success(this) : null;
    if (this instanceof _Failure) return h.failure ? h.failure(this) : null;
    return null;
  }

  when<RS, RF = RS>(h: { success: SuccessHandler<T, RS>; failure: FailureHandler<E, RF> }): RS | RF {
    if (this instanceof _Success) return h.success(this.data);
    if (this instanceof _Failure) return h.failure(this.error);
    throw new Error('Unexpected subclass');
  }

  maybeWhen<R>(h: { success?: SuccessHandler<T, R>; failure?: FailureHandler<E, R>; orElse: () => R }): R {
    if (this instanceof _Success && h.success) return h.success(this.data);
    if (this instanceof _Failure && h.failure) return h.failure(this.error);
    return h.orElse();
  }

  whenOrNull<R>(h: { success?: SuccessHandler<T, R | null>; failure?: FailureHandler<E, R | null> }): R | null {
    if (this instanceof _Success) return h.success ? h.success(this.data) : null;
    if (this instanceof _Failure) return h.failure ? h.failure(this.error) : null;
    return null;
  }

  equals(other: unknown): boolean {
    if (this === other) return true;
    if (this instanceof _Success && other instanceof _Success) return this.data === other.data;
    if (this instanceof _Failure && other instanceof _Failure) return this.error === other.error;
    return false;
  }
}

class _Success<T, E> extends Result<T, E> {
  constructor(readonly data: T) {
    super();
  }
  copyWith(p: { data?: T }): _Success<T, E> {
    return new _Success<T, E>(p.data !== undefined ? p.data : this.data);
  }
  toString(): string {
    return `Result<T, E>.success(data: ${String(this.data)})`;
  }
}

class _Failure<T, E> extends Result<T, E> {
  constructor(readonly error: E) {
    super();
  }
  copyWith(p: { error?: E }): _Failure<T, E> {
    return new _Failure<T, E>(p.error !== undefined ? p.error : this.error);
  }
  toString(): string {
    return `Result<T, E>.failure(error: ${String(this.error)})`;
  }
}

// Common application error classes
export abstract class AppError {
  constructor(readonly message: string) {}
}

export class NetworkError extends AppError {}

export class DatabaseError extends AppError {}

/**
 * The rider holds more cash than the admin's limit and must deposit before
 * going online or getting orders.
 */
export class CashLimitError extends AppError {
  readonly cashInHand: number;
  readonly limit: number;
  readonly minimumDeposit: number;
  constructor(
    message: string,
    { cashInHand = 0, limit = 0, minimumDeposit = 0 }: { cashInHand?: number; limit?: number; minimumDeposit?: number } = {},
  ) {
    super(message);
    this.cashInHand = cashInHand;
    this.limit = limit;
    this.minimumDeposit = minimumDeposit;
  }
}

/** Today's photo is mandatory and has not been taken, so the server keeps the rider offline. */
export class PhotoRequiredError extends AppError {}

/** The server took the rider offline for the night; only they can go online again. */
export class AutoOfflineError extends AppError {}

export class UnknownError extends AppError {}
