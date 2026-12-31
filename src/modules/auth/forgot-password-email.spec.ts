import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import type { NotificationService } from '../notification/notification.service';

function makeAuthHarness(options: {
  user?: { id: string; phone: string | null; email: string | null; name?: string | null; role: string; passwordHash?: string | null } | null;
  otpRow?: { id: string; phone: string; purpose: string; codeHash: string; attemptCount: number; expiresAt: Date; consumedAt: Date | null } | null;
  emailOk?: boolean;
  notificationsMissing?: boolean;
}) {
  const insertedOtps: any[] = [];
  const updatedRows: any[] = [];

  const selectResult = () => {
    const firstTable = selectQueue.shift() ?? [];
    return {
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => firstTable,
          }),
          limit: async () => firstTable,
        }),
      }),
    };
  };

  const selectQueue: any[][] = [];

  const db = {
    select: jest.fn(() => selectResult()),
    insert: jest.fn(() => ({
      values: (val: any) => {
        insertedOtps.push(val);
        return { returning: async () => [{ id: 'tok-1', ...val }] };
      },
    })),
    update: jest.fn(() => ({
      set: (val: any) => {
        updatedRows.push(val);
        return { where: async () => [] };
      },
    })),
  };

  const jwt = {
    sign: jest.fn(() => 'signed-jwt'),
  } as unknown as JwtService;

  // Deliberately enable OTP_TEST_MODE=true and non-production NODE_ENV to prove
  // forgot-password ignores testMode and never issues static 123456 or devOtp.
  const config = {
    get: (key: string) => {
      if (key === 'NODE_ENV') return 'development';
      if (key === 'OTP_TEST_MODE') return true;
      if (key === 'JWT_ACCESS_SECRET') return 'access';
      if (key === 'JWT_REFRESH_SECRET') return 'refresh';
      if (key === 'JWT_ACCESS_EXPIRES_IN') return '7d';
      if (key === 'JWT_REFRESH_EXPIRES_IN') return '90d';
      return undefined;
    },
  } as unknown as ConfigService;

  const sendDirectEmail = jest.fn().mockResolvedValue({ ok: options.emailOk ?? true, stubbed: false });
  const notifications = options.notificationsMissing
    ? undefined
    : ({ sendDirectEmail } as unknown as NotificationService);

  const service = new AuthService(db as any, jwt, config, notifications);
  return { service, db, selectQueue, insertedOtps, updatedRows, sendDirectEmail };
}

describe('AuthService forgot-password email OTP', () => {
  it.each(['customer', 'vendor', 'delivery_partner'] as const)(
    'sends a random 6-digit OTP to email (never 123456 or devOtp) for %s',
    async (role) => {
      const h = makeAuthHarness({});
      h.selectQueue.push([
        {
          id: 'user-1',
          phone: '9876543210',
          email: 'alice@example.com',
          name: 'Alice',
          role,
        },
      ]);

      const res = await h.service.requestForgotPassword('alice@example.com', role);

      expect(res.devOtp).toBeUndefined();
      expect(res.maskedEmail).toBe('a***e@example.com');
      expect(res.message).toContain('a***e@example.com');
      expect(h.sendDirectEmail).toHaveBeenCalledTimes(1);

      const [to, emailMsg] = h.sendDirectEmail.mock.calls[0];
      expect(to).toBe('alice@example.com');
      expect(emailMsg.subject).toContain('Password Reset');

      const codeMatch = emailMsg.html.match(/\b(\d{6})\b/);
      expect(codeMatch).toBeTruthy();
      const sentCode = codeMatch![1];

      expect(await bcrypt.compare(sentCode, h.insertedOtps[0].codeHash)).toBe(true);
      expect(await bcrypt.compare('123456', h.insertedOtps[0].codeHash)).toBe(false);
    },
  );

  it('rejects forgot-password when user has no email on file', async () => {
    const h = makeAuthHarness({});
    h.selectQueue.push([
      {
        id: 'user-2',
        phone: '9876543210',
        email: null,
        name: 'No Email User',
        role: 'customer',
      },
    ]);

    await expect(h.service.requestForgotPassword('9876543210', 'customer')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(h.sendDirectEmail).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when no account matches email', async () => {
    const h = makeAuthHarness({});
    h.selectQueue.push([]);

    await expect(h.service.requestForgotPassword('missing@example.com', 'vendor')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('throws ServiceUnavailableException when email provider fails', async () => {
    const h = makeAuthHarness({ emailOk: false });
    h.selectQueue.push([
      {
        id: 'user-3',
        phone: '9876543210',
        email: 'bob@example.com',
        name: 'Bob',
        role: 'delivery_partner',
      },
    ]);

    await expect(
      h.service.requestForgotPassword('bob@example.com', 'delivery_partner'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('resets password when matching email OTP is verified', async () => {
    const realCode = '482913';
    const codeHash = await bcrypt.hash(realCode, 4);
    const h = makeAuthHarness({});
    h.selectQueue.push([
      {
        id: 'user-1',
        phone: '9876543210',
        email: 'alice@example.com',
        name: 'Alice',
        role: 'customer',
        passwordHash: 'old',
      },
    ]);
    h.selectQueue.push([
      {
        id: 'otp-1',
        phone: '9876543210',
        purpose: 'reset_password:customer',
        codeHash,
        attemptCount: 0,
        expiresAt: new Date(Date.now() + 60_000),
        consumedAt: null,
      },
    ]);

    const res = await h.service.resetPasswordWithOtp('alice@example.com', realCode, 'newPass123', 'customer');

    expect(res.userId).toBe('user-1');
    expect(res.role).toBe('customer');
    expect(res.tokens.accessToken).toBe('signed-jwt');
    expect(h.updatedRows.some((u) => u.consumedAt instanceof Date)).toBe(true);
    expect(h.updatedRows.some((u) => typeof u.passwordHash === 'string')).toBe(true);
  });
});
