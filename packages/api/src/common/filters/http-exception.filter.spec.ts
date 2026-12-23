import { ArgumentsHost, ForbiddenException, Logger } from "@nestjs/common";
import { ZodError } from "zod";
import { HttpExceptionFilter } from "./http-exception.filter";

function hostWith(response: any): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ url: "/api/v1/x" }),
    }),
  } as unknown as ArgumentsHost;
}

describe("HttpExceptionFilter", () => {
  const filter = new HttpExceptionFilter();
  let response: any;

  beforeEach(() => {
    response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
  });

  it("maps a ZodError to a readable 400", () => {
    const error = new ZodError([
      {
        code: "invalid_type",
        expected: "object",
        received: "undefined",
        path: [],
        message: "Required",
      },
    ]);

    filter.catch(error, hostWith(response));

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({
          code: "VALIDATION_ERROR",
          message: "Required",
        }),
      }),
    );
  });

  it("keeps the status and message of an HttpException", () => {
    filter.catch(new ForbiddenException("nope"), hostWith(response));

    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({ message: "nope" }),
      }),
    );
  });

  it("hides internal error details and reports bad filters as 400", () => {
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => {});
    filter.catch(new Error("password column of table User"), hostWith(response));
    expect(JSON.stringify(response.json.mock.calls)).not.toContain("password column");

    const invalid = new Error("Invalid value for status");
    invalid.name = "PrismaClientValidationError";
    filter.catch(invalid, hostWith(response));
    expect(response.status).toHaveBeenLastCalledWith(400);
  });

  it("keeps a custom code and the workload figures", () => {
    filter.catch(
      new ForbiddenException({
        code: "WORKLOAD_WARNING",
        message: "Overloaded",
        assessment: { projectedScore: 40 },
      }),
      hostWith(response),
    );
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: { code: "WORKLOAD_WARNING", message: "Overloaded" },
        assessment: { projectedScore: 40 },
      }),
    );
  });
});
