/**
 * Typed failures surfaced to the presentation layer.
 *
 * The UI never sees an AxiosError — [ApiClient] maps transport and HTTP
 * errors onto these so screens can branch on type (`instanceof`), not on
 * status codes.
 */
export abstract class Failure extends Error {
  override readonly message: string;

  constructor(message: string) {
    super(message);
    this.message = message;
    // Keep `instanceof` working for subclasses of Error.
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = new.target.name;
  }

  override toString(): string {
    return `${this.name}: ${this.message}`;
  }
}

export class ServerFailure extends Failure {
  /** HTTP status, when the server produced one. */
  readonly statusCode: number | null;
  constructor(message: string = 'Something went wrong. Please try again.', statusCode: number | null = null) {
    super(message);
    this.statusCode = statusCode;
  }
}

export class NetworkFailure extends Failure {
  constructor(message: string = 'No internet connection.') {
    super(message);
  }
}

export class TimeoutFailure extends Failure {
  constructor(message: string = 'The request timed out. Please try again.') {
    super(message);
  }
}

/** 401/403 — token missing, expired beyond refresh, or role rejected. */
export class AuthFailure extends Failure {
  constructor(message: string = 'Session expired. Please log in again.') {
    super(message);
  }
}

/** 400/422 — backend validation rejected the payload. */
export class ValidationFailure extends Failure {
  /** Field-level errors when the backend supplies them. */
  readonly fieldErrors: Record<string, string>;
  constructor(message: string = 'Please check the details and try again.', fieldErrors: Record<string, string> = {}) {
    super(message);
    this.fieldErrors = fieldErrors;
  }
}

/** 429 — rate limited (the OTP routes are stricter). */
export class RateLimitFailure extends Failure {
  constructor(message: string = 'Too many attempts. Please wait a moment and try again.') {
    super(message);
  }
}

export class NotFoundFailure extends Failure {
  constructor(message: string = 'Not found.') {
    super(message);
  }
}
