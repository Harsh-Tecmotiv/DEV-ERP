import { Injectable, MessageEvent } from "@nestjs/common";
import { Observable, Subject } from "rxjs";

@Injectable()
export class NotificationEventsService {
  private readonly streams = new Map<string, Subject<MessageEvent>>();

  private streamFor(userId: string): Subject<MessageEvent> {
    let stream = this.streams.get(userId);
    if (!stream) {
      stream = new Subject<MessageEvent>();
      this.streams.set(userId, stream);
    }
    return stream;
  }

  publish(userId: string, event: MessageEvent): void {
    this.streams.get(userId)?.next(event);
  }

  publishUnread(userId: string, count: number): void {
    this.publish(userId, { type: "unread", data: { count } });
  }

  subscribe(userId: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      const stream = this.streamFor(userId);
      const subscription = stream.subscribe(subscriber);

      return () => {
        subscription.unsubscribe();
        if (!stream.observed) {
          this.streams.delete(userId);
        }
      };
    });
  }
}
