import "reflect-metadata";
import { CallHandler, ExecutionContext } from "@nestjs/common";
import { SSE_METADATA } from "@nestjs/common/constants";
import { firstValueFrom, of } from "rxjs";
import { TransformInterceptor } from "./transform.interceptor";

function contextFor(handler: () => void): ExecutionContext {
  return { getHandler: () => handler } as unknown as ExecutionContext;
}

describe("TransformInterceptor", () => {
  let interceptor: TransformInterceptor;
  const next: CallHandler = {
    handle: () => of({ type: "unread", data: { count: 3 } }),
  };

  beforeEach(() => {
    interceptor = new TransformInterceptor();
  });

  it("wraps normal HTTP responses in the API envelope", async () => {
    const handler = () => {};

    const result = await firstValueFrom(
      interceptor.intercept(contextFor(handler), next),
    );

    expect(result).toEqual({
      success: true,
      data: { type: "unread", data: { count: 3 } },
    });
  });

  it("passes SSE messages through untouched so event framing survives", async () => {
    const handler = () => {};
    Reflect.defineMetadata(SSE_METADATA, true, handler);

    const result = await firstValueFrom(
      interceptor.intercept(contextFor(handler), next),
    );

    expect(result).toEqual({ type: "unread", data: { count: 3 } });
  });
});
