export class ApiResponse<T> {
  readonly data: T | null;
  readonly message: string | null;
  readonly isSuccess: boolean;

  private constructor(data: T | null, message: string | null, isSuccess: boolean) {
    this.data = data;
    this.message = message;
    this.isSuccess = isSuccess;
  }

  /** Dart `ApiResponse.success(data, [message])`. */
  static success<T>(data: T | null, message: string | null = null): ApiResponse<T> {
    return new ApiResponse<T>(data, message, true);
  }

  /** Dart `ApiResponse.error(message, [data])`. */
  static error<T>(message: string | null, data: T | null = null): ApiResponse<T> {
    return new ApiResponse<T>(data, message, false);
  }
}
