import { ConfigService } from '@nestjs/config';
import type { Db } from '../../config/database.module';
import { UpiDeepLinkProvider } from './providers/upi-deeplink.provider';
import { CodProvider } from './providers/cod.provider';
import { RazorpayProvider } from './providers/razorpay.provider';
import { RevenueConfigService } from '../revenue/revenue-config.service';
import { WalletService } from '../wallet/wallet.service';
export type OrderType = 'grocery' | 'food';
export interface PaymentSatisfiedEvent {
    type: OrderType;
    orderId: string;
}
export declare class PaymentService {
    private readonly db;
    private readonly config;
    private readonly upi;
    private readonly cod;
    private readonly razorpay;
    private readonly revenueConfig;
    private readonly wallet;
    private readonly paymentSatisfied$;
    readonly onPaymentSatisfied: import("rxjs").Observable<PaymentSatisfiedEvent>;
    constructor(db: Db, config: ConfigService, upi: UpiDeepLinkProvider, cod: CodProvider, razorpay: RazorpayProvider, revenueConfig: RevenueConfigService, wallet: WalletService);
    private vendorIdForOrder;
    isSatisfied(status: string | null | undefined): boolean;
    private onlineProvider;
    private orderTable;
    private requireOwnOrder;
    private setOrderPaymentStatus;
    private debitWalletForOrder;
    private refundWalletPortion;
    private latestPayment;
    initiate(type: OrderType, orderId: string, customerId: string, method: 'online' | 'cod' | 'wallet', useWallet?: boolean): Promise<{
        id: string;
        status: "pending" | "failed" | "paid" | "pending_cod" | "collected" | "refund_pending" | "refunded";
        createdAt: Date;
        updatedAt: Date;
        groceryOrderId: string | null;
        foodOrderId: string | null;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        amount: number;
        upiDeepLink: string | null;
        providerRef: string | null;
        reconciledBy: string | null;
        reconciledAt: Date | null;
    }>;
    getForOrder(type: OrderType, orderId: string, customerId: string): Promise<{
        id: string;
        groceryOrderId: string | null;
        foodOrderId: string | null;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        status: "pending" | "failed" | "paid" | "pending_cod" | "collected" | "refund_pending" | "refunded";
        amount: number;
        upiDeepLink: string | null;
        providerRef: string | null;
        reconciledBy: string | null;
        reconciledAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
    }>;
    confirmByCustomer(type: OrderType, orderId: string, customerId: string): Promise<{
        id: string;
        groceryOrderId: string | null;
        foodOrderId: string | null;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        status: "pending" | "failed" | "paid" | "pending_cod" | "collected" | "refund_pending" | "refunded";
        amount: number;
        upiDeepLink: string | null;
        providerRef: string | null;
        reconciledBy: string | null;
        reconciledAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
    }>;
    markCodCollected(type: OrderType, orderId: string): Promise<void>;
    markRefundPendingIfPaid(type: OrderType, orderId: string): Promise<void>;
    restorePaymentStatusIfRestored(type: OrderType, orderId: string): Promise<void>;
    private enrichForAdmin;
    listPendingForAdmin(): Promise<{
        id: string;
        type: OrderType;
        orderId: string;
        orderCode: string;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        amount: number;
        upiDeepLink: string | null;
        customerPhone: string;
        createdAt: Date;
    }[]>;
    listFailedForAdmin(): Promise<{
        id: string;
        type: OrderType;
        orderId: string;
        orderCode: string;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        amount: number;
        upiDeepLink: string | null;
        customerPhone: string;
        createdAt: Date;
    }[]>;
    reconcile(paymentId: string, adminUserId: string, status: 'paid' | 'failed'): Promise<{
        id: string;
        groceryOrderId: string | null;
        foodOrderId: string | null;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        status: "pending" | "failed" | "paid" | "pending_cod" | "collected" | "refund_pending" | "refunded";
        amount: number;
        upiDeepLink: string | null;
        providerRef: string | null;
        reconciledBy: string | null;
        reconciledAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
    }>;
    listRefundsForAdmin(): Promise<{
        id: string;
        type: OrderType;
        orderId: string;
        orderCode: string;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        amount: number;
        upiDeepLink: string | null;
        customerPhone: string;
        createdAt: Date;
    }[]>;
    markRefunded(paymentId: string, adminUserId: string): Promise<{
        id: string;
        groceryOrderId: string | null;
        foodOrderId: string | null;
        provider: "upi_deeplink" | "cod" | "razorpay" | "wallet";
        status: "pending" | "failed" | "paid" | "pending_cod" | "collected" | "refund_pending" | "refunded";
        amount: number;
        upiDeepLink: string | null;
        providerRef: string | null;
        reconciledBy: string | null;
        reconciledAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
    }>;
    buildTestLink(amount: number): Promise<{
        upiDeepLink: string;
        amount: number;
        upiId: string;
        payeeName: string;
    }>;
    getPaymentSettings(): Promise<{
        upiId: string;
        payeeName: string;
    }>;
    updatePaymentSettings(dto: {
        upiId: string;
        payeeName?: string;
    }, adminUserId?: string): Promise<{
        upiId: string;
        payeeName: string;
        message: string;
    }>;
}
