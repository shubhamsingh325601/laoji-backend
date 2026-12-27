import { BadRequestException } from '@nestjs/common';
import { DeliveryService } from './delivery.service';
import { OrderService } from '../order/order.service';
import { deliveryPartners, foodOrders, groceryOrders, orderStatusHistory, deliveryAssignments, users, vendors, restaurants, addresses } from '../../../drizzle/schema';
import { DeliveryOrderController } from './delivery-order.controller';
import { VerifyDeliveryDto } from './dto/delivery-order.dto';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

type Row = Record<string, any>;

function makeInMemoryDb() {
  const tables = new Map<any, Row[]>([
    [users, []],
    [vendors, []],
    [restaurants, []],
    [addresses, []],
    [deliveryPartners, []],
    [groceryOrders, []],
    [foodOrders, []],
    [orderStatusHistory, []],
    [deliveryAssignments, []],
  ]);

  function evalCond(row: Row, cond: any): boolean {
    if (!cond) return true;
    // Handle drizzle SQL chunks
    const chunks: any[] = cond.queryChunks ?? [];
    if (!chunks.length) return true;
    // Inspect string representation simply via recursive flattening
    return evaluateSql(row, cond);
  }

  function extractCol(chunk: any): string | null {
    if (chunk && typeof chunk === 'object' && 'name' in chunk && 'table' in chunk) {
      // snake_case -> camelCase lookup
      return chunk.name.replace(/_([a-z])/g, (_: string, c: string) => c.toUpperCase());
    }
    return null;
  }

  function evaluateSql(row: Row, expr: any): boolean {
    const chunks: any[] = expr?.queryChunks ?? [];
    const text = chunks.map((c) => (Array.isArray(c?.value) ? c.value.join('') : '')).join('');
    // AND / OR groups
    if (chunks.some((c) => c?.queryChunks) && (text.includes(' and ') || text.includes(' or '))) {
      const sub = chunks.filter((c) => c?.queryChunks);
      if (text.includes(' or ')) return sub.some((s) => evaluateSql(row, s));
      return sub.every((s) => evaluateSql(row, s));
    }
    const col = chunks.map(extractCol).find(Boolean);
    if (!col) return true;
    const paramChunk = chunks.find((c) => c && typeof c === 'object' && 'value' in c && !Array.isArray(c.value) && 'encoder' in c);
    const val = paramChunk ? paramChunk.value : undefined;
    if (text.includes(' <> ') || text.includes(' != ')) return row[col] !== val;
    if (text.includes(' = ')) return row[col] === val;
    if (text.includes(' in ')) return Array.isArray(val) ? val.includes(row[col]) : true;
    return true;
  }

  function selectFrom(table: any) {
    let cond: any = null;
    let lim: number | undefined;
    const chain: any = {
      where(c: any) { cond = c; return chain; },
      limit(n: number) { lim = n; return chain; },
      then(resolve: any) {
        let rows = (tables.get(table) ?? []).filter((r) => evalCond(r, cond));
        if (lim !== undefined) rows = rows.slice(0, lim);
        resolve(rows.map((r) => ({ ...r })));
      },
    };
    return chain;
  }

  return {
    tables,
    select: () => ({ from: selectFrom }),
    insert: (table: any) => ({
      values(vals: Row) {
        const list = tables.get(table) ?? [];
        const row = { id: vals.id ?? `${Math.random().toString(36).slice(2, 10)}-0000-0000-0000-000000000000`, createdAt: new Date(), ...vals };
        list.push(row);
        tables.set(table, list);
        return {
          returning: async () => [{ ...row }],
          then: (resolve: any) => resolve([{ ...row }]),
        };
      },
    }),
    update: (table: any) => ({
      set(patch: Row) {
        return {
          where(cond: any) {
            const list = tables.get(table) ?? [];
            const updated: Row[] = [];
            for (const r of list) {
              if (evalCond(r, cond)) {
                Object.assign(r, patch);
                updated.push({ ...r });
              }
            }
            return {
              returning: async () => updated,
              then: (resolve: any) => resolve(updated),
            };
          },
        };
      },
    }),
  };
}

describe('Delivery OTP end-to-end flow (Food & Grocery)', () => {
  it('validates VerifyDeliveryDto and completes full order → OTP → delivered flow', async () => {
    const db = makeInMemoryDb();
    const codCollected: string[] = [];
    const settled: string[] = [];
    const pushes: { userId: string; event: string; payload: any }[] = [];

    db.tables.get(users)!.push(
      { id: 'cust-1', role: 'customer', phone: '9000000001', name: 'Customer One', status: 'active' },
      { id: 'vend-u1', role: 'vendor', phone: '9000000002', name: 'Vendor One', status: 'active' },
      { id: 'rider-u1', role: 'delivery_partner', phone: '9000000003', name: 'Rider One', status: 'active' },
    );
    db.tables.get(vendors)!.push({
      id: 'vend-1', userId: 'vend-u1', businessName: 'Test Kitchen', shopAddress: 'Main Rd', pickupLat: 24.924, pickupLng: 76.283,
    });
    db.tables.get(restaurants)!.push({ id: 'rest-1', vendorId: 'vend-1', name: 'Test Kitchen' });
    db.tables.get(addresses)!.push({ id: 'addr-1', userId: 'cust-1', formattedAddress: 'Test Street 325601', lat: 24.925, lng: 76.284 });
    db.tables.get(deliveryPartners)!.push({
      id: 'dp-1', userId: 'rider-u1', isOnline: true, kycStatus: 'pending', vehicleType: 'bike', currentLat: 24.924, currentLng: 76.283, updatedAt: new Date(),
    });

    const jobQueue = { schedule: jest.fn(), cancel: jest.fn() };
    const payments = { markCodCollected: jest.fn(async (t: string, id: string) => codCollected.push(`${t}:${id}`)) };
    const notifications = {
      notifyPush: jest.fn((userId: string, event: string, payload: any) => pushes.push({ userId, event, payload })),
      notifyEmail: jest.fn(),
      notifyAllAdminsPush: jest.fn(),
    };
    const settlements = {
      generateForDeliveredOrder: jest.fn(async (t: string, id: string) => {
        settled.push(`${t}:${id}`);
        return { vendorPayout: 90, deliveryPayout: 10, platformShare: 10 };
      }),
    };
    const riderPayouts = { forOrder: jest.fn(async () => 10) };
    const deliveryService = new DeliveryService(
      db as any, jobQueue as any, payments as any, notifications as any, settlements as any, {} as any, riderPayouts as any,
    );
    const controller = new DeliveryOrderController(deliveryService);

    for (const type of ['food', 'grocery'] as const) {
      const orderId = `${type}-order-1`;
      const table = type === 'food' ? foodOrders : groceryOrders;
      db.tables.get(table)!.push({
        id: orderId,
        customerId: 'cust-1',
        ...(type === 'food' ? { restaurantId: 'rest-1' } : { vendorId: 'vend-1' }),
        deliveryAddressId: 'addr-1',
        status: 'ready',
        paymentStatus: 'pending_cod',
        subtotal: 100,
        deliveryFee: 15,
        total: 115,
        walletAmount: 0,
        deliveryPartnerId: null,
        deliveryOtp: null,
      });
      db.tables.get(deliveryAssignments)!.push({
        id: `assign-${type}`,
        ...(type === 'food' ? { foodOrderId: orderId } : { groceryOrderId: orderId }),
        deliveryPartnerId: 'dp-1',
        outcome: 'pending',
        attemptNo: 1,
        slaDeadline: new Date(Date.now() + 300_000),
      });

      // 1. Rider accepts -> generates 6-digit OTP
      await controller.accept({ sub: 'rider-u1', role: 'delivery_partner' } as any, type, orderId);
      const orderAfterAccept = db.tables.get(table)!.find((o) => o.id === orderId)!;
      expect(orderAfterAccept.status).toBe('delivery_assigned');
      expect(orderAfterAccept.deliveryOtp).toMatch(/^\d{6}$/);
      const otp = orderAfterAccept.deliveryOtp;

      // 2. OTP visibility gate matches customer / vendor / admin / rider
      const withOtpVisibility = (OrderService.prototype as any).withOtpVisibility;
      expect(withOtpVisibility(orderAfterAccept, { userId: 'cust-1', role: 'customer' }).deliveryOtp).toBe(otp);
      expect(withOtpVisibility(orderAfterAccept, { userId: 'vend-u1', role: 'vendor' }).deliveryOtp).toBeNull();
      expect(withOtpVisibility(orderAfterAccept, { userId: 'admin-1', role: 'admin' }).deliveryOtp).toBeNull();
      expect(withOtpVisibility(orderAfterAccept, { userId: 'rider-u1', role: 'delivery_partner' }).deliveryOtp).toBeNull();

      // 3. Rider advances picked_up -> out_for_delivery (sends customer OTP push)
      await controller.advance({ sub: 'rider-u1', role: 'delivery_partner' } as any, type, orderId, { status: 'picked_up' });
      expect(db.tables.get(table)!.find((o) => o.id === orderId)!.status).toBe('picked_up');

      await controller.advance({ sub: 'rider-u1', role: 'delivery_partner' } as any, type, orderId, { status: 'out_for_delivery' });
      expect(db.tables.get(table)!.find((o) => o.id === orderId)!.status).toBe('out_for_delivery');

      // 4. DTO validation check
      const dto = plainToInstance(VerifyDeliveryDto, { otp });
      expect(await validate(dto)).toHaveLength(0);

      // 5. Wrong OTP rejected
      await expect(
        controller.verifyDelivery({ sub: 'rider-u1', role: 'delivery_partner' } as any, type, orderId, { otp: otp === '000000' ? '111111' : '000000' }),
      ).rejects.toThrow(BadRequestException);
      expect(db.tables.get(table)!.find((o) => o.id === orderId)!.status).toBe('out_for_delivery');

      // 6. Correct OTP marks delivered, collects COD, creates settlement
      const res = await controller.verifyDelivery({ sub: 'rider-u1', role: 'delivery_partner' } as any, type, orderId, { otp });
      expect(res).toEqual({ ok: true });
      expect(db.tables.get(table)!.find((o) => o.id === orderId)!.status).toBe('delivered');
      expect(codCollected).toContain(`${type}:${orderId}`);
      expect(settled).toContain(`${type}:${orderId}`);

      // 7. Double-tap idempotency
      const res2 = await controller.verifyDelivery({ sub: 'rider-u1', role: 'delivery_partner' } as any, type, orderId, { otp });
      expect(res2).toEqual({ ok: true, alreadyDelivered: true });
    }
  });

  it('also marks delivered when rider enters correct OTP from picked_up (older rider APK)', async () => {
    const db = makeInMemoryDb();
    db.tables.get(users)!.push(
      { id: 'cust-1', role: 'customer', phone: '9000000001', name: 'Customer', status: 'active' },
      { id: 'rider-u1', role: 'delivery_partner', phone: '9000000003', name: 'Rider', status: 'active' },
    );
    db.tables.get(deliveryPartners)!.push({
      id: 'dp-1', userId: 'rider-u1', isOnline: true, kycStatus: 'pending', vehicleType: 'bike', currentLat: 24.924, currentLng: 76.283, updatedAt: new Date(),
    });
    db.tables.get(foodOrders)!.push({
      id: 'food-picked', customerId: 'cust-1', restaurantId: 'rest-1', deliveryAddressId: 'addr-1',
      status: 'picked_up', paymentStatus: 'pending_cod', subtotal: 100, deliveryFee: 10, total: 110, walletAmount: 0,
      deliveryPartnerId: 'dp-1', deliveryOtp: '042819', // leading zero test!
    });
    const svc = new DeliveryService(
      db as any,
      { schedule: jest.fn(), cancel: jest.fn() } as any,
      { markCodCollected: jest.fn() } as any,
      { notifyPush: jest.fn(), notifyEmail: jest.fn(), notifyAllAdminsPush: jest.fn() } as any,
      { generateForDeliveredOrder: jest.fn(async () => ({ deliveryPayout: 10, vendorPayout: 90, platformShare: 10 })) } as any,
      {} as any,
      { forOrder: jest.fn(async () => 10) } as any,
    );
    const res = await svc.verifyDelivery('rider-u1', 'food', 'food-picked', '042819');
    expect(res).toEqual({ ok: true });
    expect(db.tables.get(foodOrders)![0].status).toBe('delivered');
  });
});
