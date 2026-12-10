import { NextFunction } from "express";

/**
 * Express 5 leaves `req.body` undefined when a request has no body, while
 * request schemas expect an object. Normalize it once, globally.
 */
export function defaultBodyToObject(
  request: any,
  _response: any,
  next: NextFunction,
): void {
  if (request.body === undefined) {
    request.body = {};
  }
  next();
}
