import { IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, Min, ValidateIf } from 'class-validator';

export const REVENUE_CONFIG_SCOPES = ['global', 'category', 'vendor'] as const;
export const COMMISSION_TYPES = ['percentage', 'fixed'] as const;

export class CreateRevenueConfigDto {
  @IsIn(REVENUE_CONFIG_SCOPES)
  scope: (typeof REVENUE_CONFIG_SCOPES)[number];

  @ValidateIf((o) => o.scope !== 'global')
  @IsUUID()
  scopeRefId?: string;

  @IsNumber()
  @Min(0)
  @Max(1)
  commissionPct: number;

  @IsOptional()
  @IsIn(COMMISSION_TYPES)
  commissionType?: (typeof COMMISSION_TYPES)[number];

  @IsOptional()
  @ValidateIf((o) => o.commissionFixed !== null && o.commissionFixed !== undefined)
  @IsNumber()
  @Min(0)
  commissionFixed?: number | null;

  @IsNumber()
  @Min(0)
  deliveryFeeFlat: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  freeDeliveryThreshold?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFeeTier1?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFeeTier2?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFeeTier3?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minOrderValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  codThreshold?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsDateString()
  effectiveFrom: string;
}
