import { InviteUserInput } from "@erp/shared";

export class InviteUserDto implements InviteUserInput {
  email!: string;
  role!: "SUB_ADMIN" | "EMPLOYEE";
  department?: string;
  reportingManagerId?: string;
}
