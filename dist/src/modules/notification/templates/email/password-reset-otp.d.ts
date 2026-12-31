import type { EmailMessage } from '../../notification.types';
export declare function passwordResetOtpEmail(params: {
    code: string;
    name?: string | null;
    role?: string;
    expiresInMinutes?: number;
}): EmailMessage;
