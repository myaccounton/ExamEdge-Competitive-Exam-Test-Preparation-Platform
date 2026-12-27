export class HttpError extends Error {
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code || "HTTP_ERROR";
  }
}

export function badRequest(message, code) {
  return new HttpError(400, message, code || "BAD_REQUEST");
}
export function unauthorized(message, code) {
  return new HttpError(401, message || "Unauthorized", code || "UNAUTHORIZED");
}
export function forbidden(message, code) {
  return new HttpError(403, message || "Forbidden", code || "FORBIDDEN");
}
export function notFound(message, code) {
  return new HttpError(404, message || "Not found", code || "NOT_FOUND");
}

export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);
  const fail = (status, code, message) => res.status(status).json({ ok: false, code, message });
  if (err?.code === 11000) return fail(409, "CONFLICT", "A matching record already exists");
  if (err?.name === "CastError" || err?.name === "ValidationError") {
    return fail(400, "VALIDATION_ERROR", "Invalid field value");
  }
  if (err?.name === "ZodError") {
    return fail(400, "VALIDATION_ERROR", err.issues?.[0]?.message || "Validation failed");
  }
  if (err?.type === "entity.parse.failed") return fail(400, "INVALID_JSON", "Invalid JSON body");
  if (err?.type === "entity.too.large" || err?.code === "LIMIT_FILE_SIZE") {
    return fail(413, "PAYLOAD_TOO_LARGE", "Request too large");
  }
  const status = err?.statusCode;
  if (err instanceof HttpError && ["PAYMENTS_DISABLED","PAYMENT_PROVIDER"].includes(err.code)) {
    return fail(status,err.code,err.message);
  }
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return fail(status, err.code || "REQUEST_ERROR", err.message || "Request failed");
  }
  console.error("Request failed", err?.name, err?.code, err?.stack?.split("\n").slice(1, 4));
  return fail(500, "INTERNAL_ERROR", "Internal server error");
}
