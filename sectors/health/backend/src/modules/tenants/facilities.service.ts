import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors/domain.error";
import { AuditService } from "../audit/audit.service";
import { FacilitiesRepository } from "./facilities.repository";

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly repo: FacilitiesRepository,
    private readonly audit: AuditService,
  ) {}
  list() {
    return this.repo.list();
  }
  async assign(facility: string, user: string, status = "active") {
    if (!this.repo.permissions().includes("tenant:admin"))
      throw DomainError.forbidden("tenant:admin required");
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (
      !uuid.test(facility) ||
      !uuid.test(user) ||
      !["active", "suspended", "revoked"].includes(status)
    )
      throw DomainError.validation(
        "Facility, global_user_id and a valid status required",
      );
    return this.repo.withIsolation(async (tx) => {
      if (!(await this.repo.find(facility, tx)))
        throw DomainError.notFound("Facility", facility);
      const row = await this.repo.assign(facility, user, status, tx);
      await this.audit.record(tx, {
        operation: "facility.membership.change",
        resourceType: "facility_membership",
        resourceId: String(row.membership_id),
        after: { facility_id: facility, global_user_id: user, status },
      });
      return row;
    });
  }
}
