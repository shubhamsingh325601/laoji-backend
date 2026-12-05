import { SplashService } from './splash.service';
export declare class PublicSplashController {
    private readonly splash;
    constructor(splash: SplashService);
    get(app?: string): Promise<import("./splash.service").SplashConfig & {
        configured: boolean;
    }>;
}
export declare class AdminSplashController {
    private readonly splash;
    constructor(splash: SplashService);
    list(): Promise<{
        splashes: (import("./splash.service").SplashConfig & {
            configured: boolean;
        })[];
    }>;
    save(app: string, body: unknown): Promise<import("./splash.service").SplashConfig & {
        configured: boolean;
    }>;
}
