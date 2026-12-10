import { ArgumentsHost, ForbiddenException } from "@nestjs/common";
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
});
