import {
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Injectable,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { SSE_METADATA } from "@nestjs/common/constants";
import { ApiResponse } from "@erp/shared";

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    // SSE frames are already the wire format: wrapping them would strip the
    // `event:` field and break the client's event listeners.
    if (Reflect.getMetadata(SSE_METADATA, context.getHandler())) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data) => {
        if (data && data.success === false) {
          return data;
        }
        const response: ApiResponse = { success: true, data };
        return response;
      }),
    );
  }
}
