/**
 * One error vocabulary for the whole platform (API_SPEC.md §1.4).
 * Messages are plain English and safe to show to users.
 */
export const ERROR_CODES = {
  UNAUTHENTICATED: 401,
  REAUTH_REQUIRED: 403,
  EMAIL_NOT_VERIFIED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  VALIDATION_FAILED: 422,
  PLAN_REQUIRED: 402,
  QUOTA_EXCEEDED: 429,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 503,
  NOT_CONFIGURED: 503,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export const DEFAULT_ERROR_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Please sign in to continue.',
  REAUTH_REQUIRED: 'For your security, please confirm your password to continue.',
  EMAIL_NOT_VERIFIED: 'Please verify your email address first. Check your inbox for our link.',
  FORBIDDEN: "You don't have permission to do that.",
  NOT_FOUND: "We couldn't find that.",
  CONFLICT: 'Someone else changed this. Please review and try again.',
  PAYLOAD_TOO_LARGE: 'That file is too large.',
  UNSUPPORTED_MEDIA_TYPE: 'That file type is not supported. Please use PDF, JPG or PNG.',
  VALIDATION_FAILED: 'Please check the highlighted fields.',
  PLAN_REQUIRED: 'This feature is part of a paid plan.',
  QUOTA_EXCEEDED: "You've reached this month's limit for your plan.",
  RATE_LIMITED: 'Too many attempts. Please wait a moment and try again.',
  UPSTREAM_UNAVAILABLE: 'A service we rely on is not responding. Please try again shortly.',
  NOT_CONFIGURED: 'This part of PawPilot is not set up yet.',
  INTERNAL: 'Something went wrong on our side. Please try again.',
};

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string>;
    requestId?: string;
    details?: Record<string, unknown>;
  };
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string>;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message?: string,
    opts: { fields?: Record<string, string>; details?: Record<string, unknown> } = {},
  ) {
    super(message ?? DEFAULT_ERROR_MESSAGES[code]);
    this.name = 'AppError';
    this.code = code;
    this.status = ERROR_CODES[code];
    this.fields = opts.fields;
    this.details = opts.details;
  }

  toBody(requestId?: string): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
        ...(this.details ? { details: this.details } : {}),
        ...(requestId ? { requestId } : {}),
      },
    };
  }
}

export function isApiErrorBody(v: unknown): v is ApiErrorBody {
  return (
    typeof v === 'object' &&
    v !== null &&
    'error' in v &&
    typeof (v as ApiErrorBody).error?.code === 'string'
  );
}
