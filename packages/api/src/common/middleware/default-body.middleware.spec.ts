import { defaultBodyToObject } from "./default-body.middleware";

describe("defaultBodyToObject", () => {
  it("defaults an undefined body to an empty object", () => {
    const request: any = {};
    const next = jest.fn();

    defaultBodyToObject(request, {}, next);

    expect(request.body).toEqual({});
    expect(next).toHaveBeenCalled();
  });

  it("keeps an existing body untouched", () => {
    const request: any = { body: { a: 1 } };
    const next = jest.fn();

    defaultBodyToObject(request, {}, next);

    expect(request.body).toEqual({ a: 1 });
  });
});
