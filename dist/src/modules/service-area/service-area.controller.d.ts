import { ServiceAreaService } from './service-area.service';
export declare class PublicServiceAreaController {
    private readonly areas;
    constructor(areas: ServiceAreaService);
    list(): Promise<{
        areas: import("./service-area.service").ServiceAreaRow[];
    }>;
}
export declare class AdminServiceAreaController {
    private readonly areas;
    constructor(areas: ServiceAreaService);
    list(): Promise<{
        areas: import("./service-area.service").ServiceAreaRow[];
    }>;
    create(body: unknown): Promise<import("./service-area.service").ServiceAreaRow>;
    update(id: string, body: unknown): Promise<import("./service-area.service").ServiceAreaRow>;
    remove(id: string): Promise<{
        ok: true;
    }>;
    applyToVendors(id: string): Promise<{
        updated: number;
        radiusKm: number;
    }>;
}
