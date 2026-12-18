import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export const FUND_STATUS_FILTERS = ['active', 'archived'] as const;
export type FundStatusFilter = (typeof FUND_STATUS_FILTERS)[number];

export class FundQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeArchived?: boolean = false;

  // 'archived' lists only user-archived funds (reason 'archived'), newest
  // first. Absent or 'active' keeps the default listing.
  @IsOptional()
  @IsIn(FUND_STATUS_FILTERS)
  status?: FundStatusFilter;
}
