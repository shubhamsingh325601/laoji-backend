import type { Db } from '../../config/database.module';
export declare const DEFAULT_SERVICE_RADIUS_KM = 10;
export declare const MAX_SERVICE_RADIUS_KM = 100;
export interface ServiceAreaInput {
    name: string;
    centerLat: number;
    centerLng: number;
    radiusKm: number;
    isActive: boolean;
}
export interface ServiceAreaRow extends ServiceAreaInput {
    id: string;
}
export declare function validateServiceArea(input: unknown, partial?: boolean): Partial<ServiceAreaInput>;
export declare function findCoveringArea<T extends {
    centerLat: number;
    centerLng: number;
    radiusKm: number;
}>(areas: T[], lat: number, lng: number): T | null;
export declare class ServiceAreaService {
    private readonly db;
    constructor(db: Db);
    list(onlyActive?: boolean): Promise<ServiceAreaRow[]>;
    create(input: unknown): Promise<ServiceAreaRow>;
    update(id: string, input: unknown): Promise<ServiceAreaRow>;
    remove(id: string): Promise<{
        ok: true;
    }>;
    applyRadiusToVendors(id: string): Promise<{
        updated: number;
        radiusKm: number;
    }>;
    coverage(lat: number, lng: number): Promise<{
        configured: boolean;
        area: ServiceAreaRow | null;
    }>;
    assertCovered(lat: number, lng: number): Promise<ServiceAreaRow | null>;
}
