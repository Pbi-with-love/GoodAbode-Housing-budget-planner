export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  private constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }

  static badRequest(message: string, code = 'bad_request'): AppError {
    return new AppError(message, 400, code);
  }

  static unauthorized(message: string, code = 'unauthorized'): AppError {
    return new AppError(message, 401, code);
  }

  static forbidden(message: string, code = 'forbidden'): AppError {
    return new AppError(message, 403, code);
  }

  static notFound(message: string, code = 'not_found'): AppError {
    return new AppError(message, 404, code);
  }

  static conflict(message: string, code = 'conflict'): AppError {
    return new AppError(message, 409, code);
  }

  static payloadTooLarge(message: string, code = 'payload_too_large'): AppError {
    return new AppError(message, 413, code);
  }

  static unsupportedMediaType(message: string, code = 'unsupported_media_type'): AppError {
    return new AppError(message, 415, code);
  }

  static unavailable(message: string, code = 'service_unavailable'): AppError {
    return new AppError(message, 503, code);
  }

  static internal(message: string, code = 'internal_error'): AppError {
    return new AppError(message, 500, code);
  }

  toJSON(): { error: string; code: string } {
    return { error: this.message, code: this.code };
  }
}
