import { ExceptionFilter, Catch, ArgumentsHost, HttpException } from "@nestjs/common";
import { ZodError } from "zod";
import { ApiError } from "@erp/shared";

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    let status = 500;
    let code = "INTERNAL_SERVER_ERROR";
    let message = "An unexpected error occurred";

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse() as
        | string
        | { message: string | string[]; error?: string };
      if (typeof res === "string") {
        message = res;
      } else {
        message = Array.isArray(res.message) ? res.message[0] : res.message ?? message;
        code = res.error ?? `HTTP_${status}`;
      }
    } else if (exception instanceof ZodError) {
      status = 400;
      code = "VALIDATION_ERROR";
      message = exception.issues[0]?.message ?? "Invalid request";
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    const errorBody: ApiError = {
      code,
      message,
    };

    response.status(status).json({
      success: false,
      error: errorBody,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
