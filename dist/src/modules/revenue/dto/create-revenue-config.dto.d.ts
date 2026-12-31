export declare const REVENUE_CONFIG_SCOPES: readonly ["global", "category", "vendor"];
export declare const COMMISSION_TYPES: readonly ["percentage", "fixed"];
export declare class CreateRevenueConfigDto {
    scope: (typeof REVENUE_CONFIG_SCOPES)[number];
    scopeRefId?: string;
    commissionPct: number;
    commissionType?: (typeof COMMISSION_TYPES)[number];
    commissionFixed?: number | null;
    deliveryFeeFlat: number;
    freeDeliveryThreshold?: number;
    deliveryFeeTier1?: number;
    deliveryFeeTier2?: number;
    deliveryFeeTier3?: number;
    minOrderValue?: number;
    codThreshold?: number;
    notes?: string;
    effectiveFrom: string;
}
