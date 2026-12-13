import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { WorkloadController } from "./workload.controller";
import { WorkloadService } from "./workload.service";

@Module({
  imports: [PrismaModule],
  controllers: [WorkloadController],
  providers: [WorkloadService],
  exports: [WorkloadService],
})
export class WorkloadModule {}
