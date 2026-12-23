import { DEFAULT_TIME_ZONE, todayIn } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";

/** The organisation's time zone and the calendar day it is there now. */
export async function orgClock(prisma: PrismaService, now = new Date()) {
  const row = await prisma.systemSetting.findUnique({
    where: { key: "organization.timezone" },
  });
  let timeZone = typeof row?.value === "string" ? row.value : DEFAULT_TIME_ZONE;
  try {
    return { timeZone, today: todayIn(timeZone, now) };
  } catch {
    // A value saved before the setting was validated
    timeZone = DEFAULT_TIME_ZONE;
    return { timeZone, today: todayIn(timeZone, now) };
  }
}
