export declare class SendAreaPushDto {
    target: 'customer' | 'vendor' | 'delivery_partner';
    title: string;
    message: string;
    imageUrl?: string;
    link?: string;
}
