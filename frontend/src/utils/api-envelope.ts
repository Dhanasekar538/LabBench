export type ApiErrorCode = "UNAUTHENTICATED" | "FORBIDDEN_ROLE" | "NOT_IMPLEMENTED" | (string & {});

export interface SuccessBody<T> {
  data: T;
  meta: { requestId: string };
}

export interface ErrorBody {
  error: { code: string; message: string; details: Record<string, unknown> };
  meta: { requestId: string };
}

const REQUEST_ID_HEADER = "X-Request-Id";

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function successResponse<T>(
  data: T,
  status = 200,
  requestId: string = newRequestId(),
): Response {
  const body: SuccessBody<T> = { data, meta: { requestId } };
  return Response.json(body, { status, headers: { [REQUEST_ID_HEADER]: requestId } });
}

export function errorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  details: Record<string, unknown> = {},
  requestId: string = newRequestId(),
): Response {
  const body: ErrorBody = { error: { code, message, details }, meta: { requestId } };
  return Response.json(body, { status, headers: { [REQUEST_ID_HEADER]: requestId } });
}

export function unauthenticated(requestId?: string): Response {
  return errorResponse(401, "UNAUTHENTICATED", "Authentication is required", {}, requestId);
}

export function forbiddenRole(requestId?: string): Response {
  return errorResponse(403, "FORBIDDEN_ROLE", "Your role is not allowed to do this", {}, requestId);
}

export function notImplemented(requestId?: string): Response {
  return errorResponse(
    501,
    "NOT_IMPLEMENTED",
    "This operation is not implemented yet",
    {},
    requestId,
  );
}
