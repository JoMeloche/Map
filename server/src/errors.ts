export type ErrorCode =
  | "bad_request"
  | "outside_region"
  | "no_route"
  | "rate_limited"
  | "upstream_unavailable"
  | "not_found";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  outside_region: 422,
  no_route: 422,
  rate_limited: 429,
  upstream_unavailable: 502,
  not_found: 404,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
    this.status = STATUS[code];
  }
}
