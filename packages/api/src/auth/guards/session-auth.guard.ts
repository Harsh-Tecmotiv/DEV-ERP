import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthGuard as PassportAuthGuard } from "@nestjs/passport";
import { Request } from "express";

export class SessionAuthGuard extends PassportAuthGuard("session") {
  getRequest(context: ExecutionContext): Request {
    const req = context.switchToHttp().getRequest();
    return req;
  }
}
