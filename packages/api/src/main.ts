import * as fs from "fs";
import * as path from "path";
import express, { NextFunction, Request, Response } from "express";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe, VersioningType } from "@nestjs/common";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { TransformInterceptor } from "./common/interceptors/transform.interceptor";
import { defaultBodyToObject } from "./common/middleware/default-body.middleware";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Behind Render's proxy: without this every user shares one rate limit
  app.getHttpAdapter().getInstance().set("trust proxy", 1);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  });

  app.use(cookieParser());
  app.use(defaultBodyToObject);

  app.setGlobalPrefix("api");
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: "1",
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  const webDistCandidates = [
    path.resolve(process.cwd(), "packages/web/dist"),
    path.resolve(__dirname, "../../web/dist"),
  ];
  const webDistDir = webDistCandidates.find((dir) =>
    fs.existsSync(path.join(dir, "index.html")),
  );

  if (process.env.NODE_ENV === "production" && webDistDir) {
    const expressApp = app.getHttpAdapter().getInstance();
    expressApp.use(express.static(webDistDir));
    expressApp.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) {
        return next();
      }
      return res.sendFile(path.join(webDistDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 4000;
  await app.listen(port, "0.0.0.0");
  console.log(`ERP Personnel API listening on :${port}`);
}

bootstrap();
