import type { Db } from '../../config/database.module';
export declare const SPLASH_APPS: readonly ["customer", "vendor", "rider"];
export type SplashApp = (typeof SPLASH_APPS)[number];
export interface SplashConfig {
    app: SplashApp;
    enabled: boolean;
    imageUrl: string | null;
    durationMs: number;
    skippable: boolean;
}
export declare const MIN_SPLASH_MS = 1000;
export declare const MAX_SPLASH_MS = 10000;
export declare function assertSplashApp(app: unknown): SplashApp;
export declare function validateSplash(input: unknown): Omit<SplashConfig, 'app'>;
export declare class SplashService {
    private readonly db;
    constructor(db: Db);
    get(app: SplashApp): Promise<SplashConfig & {
        configured: boolean;
    }>;
    listAll(): Promise<(SplashConfig & {
        configured: boolean;
    })[]>;
    save(app: SplashApp, input: unknown): Promise<SplashConfig & {
        configured: boolean;
    }>;
}
