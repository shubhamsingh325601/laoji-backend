import type { Db } from '../../config/database.module';
import { NewCustomerDeliveryService } from './new-customer-delivery.service';
import { RevenueConfigService, type ResolvedRevenueConfig } from './revenue-config.service';
export interface PricingSettings {
    outerZoneRadiusKm: number;
    outerZoneFee: number;
    longDistanceKm: number;
    longDistanceFreeMin: number;
}
export declare const DEFAULT_PRICING_SETTINGS: PricingSettings;
export interface MinOrderTier {
    fromKm: number;
    toKm: number | null;
    minOrderAmount: number;
}
export declare function validatePricingSettings(input: unknown): PricingSettings;
export declare function validateMinOrderTiers(tiers: unknown): MinOrderTier[];
export declare function minOrderForDistance(tiers: MinOrderTier[], distanceKm: number): number | null;
export declare class PricingService {
    private readonly db;
    private readonly newCustomerDelivery;
    private readonly revenueConfig;
    constructor(db: Db, newCustomerDelivery: NewCustomerDeliveryService, revenueConfig: RevenueConfigService);
    getSettings(): Promise<PricingSettings>;
    saveSettings(input: unknown): Promise<PricingSettings>;
    listMinOrderTiers(): Promise<MinOrderTier[]>;
    replaceMinOrderTiers(tiers: unknown): Promise<MinOrderTier[]>;
    minOrderValue(distanceKm: number, globalMin: number): Promise<number>;
    deliveryQuote(args: {
        revenue: ResolvedRevenueConfig;
        distanceKm: number;
        subtotal: number;
        outerZone: boolean;
        offerApplied: boolean;
    }): Promise<{
        revenue: ResolvedRevenueConfig;
        minOrderValue: number;
        freeDeliveryThreshold: number;
        baseFee: number;
        deliveryFee: number;
    }>;
    preview(distanceKm: number, subtotal: number, outerZone: boolean): Promise<{
        distanceKm: number;
        subtotal: number;
        outerZone: boolean;
        minOrderValue: number;
        belowMinimum: boolean;
        freeDeliveryThreshold: number;
        deliveryFee: number;
        total: number;
    }>;
}
