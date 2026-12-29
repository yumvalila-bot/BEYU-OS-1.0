import { Injectable } from "@nestjs/common";
import { BaseRepository } from "../../common/db/base.repository";
import { DbConnection } from "../identity/db-connection";

@Injectable()
export class FacilitiesRepository extends BaseRepository {
  tenant(): string {
    return this.tenantContext.tenantId();
  }
  actor(): string | null {
    return this.actorId();
  }
  permissions(): string[] {
    return this.tenantContext.current()?.permissions ?? [];
  }
  list() {
    const admin = this.permissions().includes("tenant:admin");
    return this.withIsolation((tx) =>
      tx.query(
        `SELECT f.facility_id,f.facility_code,f.facility_name,f.facility_type,f.operating_status,f.country_code,f.entity_code
      FROM health.facilities f WHERE f.tenant_id=$1 AND f.voided_at IS NULL AND f.operating_status='active' AND ($3::boolean OR EXISTS (SELECT 1 FROM health.facility_memberships m WHERE m.tenant_id=f.tenant_id AND m.facility_id=f.facility_id AND m.global_user_id=$2 AND m.status='active') OR (NOT EXISTS (SELECT 1 FROM health.facility_memberships denied WHERE denied.tenant_id=f.tenant_id AND denied.facility_id=f.facility_id AND denied.global_user_id=$2 AND denied.status<>'active') AND EXISTS (SELECT 1 FROM health.practitioners p WHERE p.tenant_id=f.tenant_id AND p.global_user_id=$2 AND p.voided_at IS NULL AND f.facility_id=ANY(p.facility_ids)))) ORDER BY f.facility_name`,
        [this.tenant(), this.actor(), admin],
      ),
    );
  }
  async find(id: string, tx: DbConnection) {
    const rows = await tx.query(
      `SELECT facility_id FROM health.facilities WHERE facility_id=$1 AND tenant_id=$2 AND operating_status='active' AND voided_at IS NULL`,
      [id, this.tenant()],
    );
    return rows[0] ?? null;
  }
  async assign(
    facility: string,
    user: string,
    status: string,
    tx: DbConnection,
  ) {
    const rows = await tx.query(
      `INSERT INTO health.facility_memberships (tenant_id,facility_id,global_user_id,status,created_by) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (tenant_id,facility_id,global_user_id) DO UPDATE SET status=EXCLUDED.status RETURNING *`,
      [this.tenant(), facility, user, status, this.actor()],
    );
    return rows[0];
  }
}
