import { Module } from "@nestjs/common";
import { OutreachController } from "./outreach.controller";
import {
  OutreachService,
  OutreachProgrammeRepository,
  OutreachSiteRepository,
  OutreachSessionRepository,
  OutreachScreeningRepository,
} from "./outreach.service";
import { IdentityModule } from "../identity/identity.module";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { EventsModule } from "../events/events.module";

/**
 * Community outreach domain (migration 055). Owns programme delivery only:
 * referrals, follow-ups, identity and money remain with their canonical owners.
 */
@Module({
  imports: [IdentityModule, AuthModule, AuditModule, EventsModule],
  controllers: [OutreachController],
  providers: [
    OutreachService,
    OutreachProgrammeRepository,
    OutreachSiteRepository,
    OutreachSessionRepository,
    OutreachScreeningRepository,
  ],
  exports: [OutreachService],
})
export class OutreachModule {}
