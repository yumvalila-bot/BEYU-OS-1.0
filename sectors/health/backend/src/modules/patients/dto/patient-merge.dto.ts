import {
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from "class-validator";

export const MERGE_ORIGINS = [
  "manual",
  "registration",
  "emergency",
  "screening",
  "import",
] as const;

export class ProposeMergeDto {
  @IsUUID(4)
  survivor_patient_id!: string;

  @IsUUID(4)
  duplicate_patient_id!: string;

  @IsOptional()
  @IsIn(MERGE_ORIGINS)
  origin?: (typeof MERGE_ORIGINS)[number];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  matched_on?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  match_score?: number;

  @IsOptional()
  @IsString()
  rationale?: string;
}

export class ReviewMergeDto {
  @IsIn(["approve", "reject"])
  decision!: "approve" | "reject";

  @IsOptional()
  @IsString()
  note?: string;
}

export class RevertMergeDto {
  @IsString()
  @MinLength(1)
  reason!: string;
}
