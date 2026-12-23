import { ExceptionFilter, Catch, ArgumentsHost, HttpException, Logger } from "@nestjs/common";
import { ZodError } from "zod";
import { ApiError } from "@erp/shared";

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    let status = 500;
    let code = "INTERNAL_SERVER_ERROR";
    let assessment: unknown;
    let message = "An unexpected error occurred";

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse() as
        | string
        | { message: string | string[]; error?: string; code?: string; assessment?: unknown };
      if (typeof res === "string") {
        message = res;
      } else {
        message = Array.isArray(res.message) ? res.message[0] : res.message ?? message;
        code = res.code ?? res.error ?? `HTTP_${status}`;
        // The web shows the figures behind a workload refusal
        assessment = res.assessment;
      }
    } else if (exception instanceof ZodError) {
      status = 400;
      code = "VALIDATION_ERROR";
      message = exception.issues[0]?.message ?? "Invalid request";
    } else if ((exception as Error)?.name === "PrismaClientValidationError") {
      status = 400;
      code = "VALIDATION_ERROR";
      message = "Invalid request";
    } else {
      // Details stay in the server log; the client gets the generic message
      this.logger.error(
        `${request.method} ${request.url}`,
        (exception as Error)?.stack ?? String(exception),
      );
    }

    const errorBody: ApiError = {
      code,
      message,
    };

    response.status(status).json({
      success: false,
      error: errorBody,
      ...(assessment ? { assessment } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
