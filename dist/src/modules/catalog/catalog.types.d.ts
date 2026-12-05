export declare function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number;
export declare function roundKm(km: number): number;
export declare const BUSINESS_TYPES: readonly ["grocery", "restaurant", "stationery", "vegetables", "vegetable", "fruits", "dairy", "bakery", "clothing", "medical", "vegetables_fruits", "electronics", "general"];
export declare const BUSINESS_TYPE_ROOT_CATEGORY: Record<string, string>;
export declare function categoryBusinessType(category: {
    parentId: string | null;
    businessType: string | null;
}, byId: Map<string, {
    businessType: string | null;
}>): string;
export declare function isCategoryVisibleTo(categoryType: string, vendorBusinessType: string): boolean;
export declare const DEFAULT_PICKUP: {
    readonly lat: 24.924;
    readonly lng: 76.283;
};
export declare const DEFAULT_VENDOR_RADIUS_KM = 10;
export declare function isDefaultPickup(lat: number, lng: number): boolean;
export declare const CORE_DELIVERY_RADIUS_KM = 2;
export declare const OUTER_ZONE_DELIVERY_FEE = 15;
export declare function isOutsideCoreZone(lat: number, lng: number): boolean;
export declare function istDateString(now?: Date): string;
export interface BusinessHoursDay {
    day: number;
    isOpen: boolean;
    openTime: string;
    closeTime: string;
}
export declare function isVendorOpenNow(vendor: {
    isOpen: boolean;
    businessHours: BusinessHoursDay[] | null;
}, now?: Date): boolean;
export declare function isWithinSchedule(businessHours: BusinessHoursDay[], now?: Date): boolean;
