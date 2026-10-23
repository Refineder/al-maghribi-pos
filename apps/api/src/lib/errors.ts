export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly error?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg, "Bad Request");
export const unauthorized = (msg = "Unauthorized") => new HttpError(401, msg, "Unauthorized");
export const forbidden = (msg = "Forbidden") => new HttpError(403, msg, "Forbidden");
export const notFound = (msg = "Not found") => new HttpError(404, msg, "Not Found");
export const conflict = (msg: string) => new HttpError(409, msg, "Conflict");
