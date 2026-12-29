import { Module } from "@nestjs/common";
import { ResearchController } from "./research.controller";
import {
  ResearchService,
  ResearchProtocolRepository,
  ResearchEthicsRepository,
  ResearchAmendmentRepository,
  ResearchParticipantRepository,
  ResearchVisitRepository,
  ResearchAdverseEventRepository,
  ResearchDeviationRepository,
  ResearchDatasetRepository,
  ResearchDatasetGrantRepository,
} from "./research.service";
import { IdentityModule } from "../identity/identity.module";
import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { EventsModule } from "../events/events.module";

/**
 * Clinical research domain (migration 054).
 *
 * Owns the research workflow only. It deliberately does NOT own patients,
 * consents, encounters, documents or referrals: those are read from their
 * canonical tables so the sector never grows a second patient master, a second
 * consent model or a second clinical record.
 */
@Module({
  imports: [IdentityModule, AuthModule, AuditModule, EventsModule],
  controllers: [ResearchController],
  providers: [
    ResearchService,
    ResearchProtocolRepository,
    ResearchEthicsRepository,
    ResearchAmendmentRepository,
    ResearchParticipantRepository,
    ResearchVisitRepository,
    ResearchAdverseEventRepository,
    ResearchDeviationRepository,
    ResearchDatasetRepository,
    ResearchDatasetGrantRepository,
  ],
  exports: [ResearchService],
})
export class ResearchModule {}
