import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  GLOBAL_PREFIX,
  TestUser,
  createTestApp,
  deleteTestUsers,
  registerTestUser,
} from './utils/test-app';

interface ActivityRow {
  type: 'transaction' | 'transfer';
  id: string;
  amount: string;
  amountFormatted: string;
  currency: string;
  occurredOn: string;
  description?: string | null;
  subtype?: string;
  fundId?: string;
  categoryId?: string;
  fromFundId?: string;
  toFundId?: string;
  note?: string | null;
}

interface ActivityBody {
  data: ActivityRow[];
  total: number;
  page: number;
  limit: number;
}

interface Seed {
  user: TestUser;
  disponibleId: string;
  reservaId: string;
  sueldoCategoryId: string;
  superCategoryId: string;
  sueldoId: string;
  superId: string;
  ahorroId: string;
  farmaciaId: string;
}

describe('GET /activity (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let seedA: Seed;
  let userB: TestUser;
  let bIncomeId: string;

  const auth = (user: TestUser) => `Bearer ${user.accessToken}`;

  async function post(user: TestUser, path: string, body: object) {
    const res = await request(app.getHttpServer())
      .post(`/${GLOBAL_PREFIX}/${path}`)
      .set('Authorization', auth(user))
      .send(body)
      .expect(201);
    return (res.body as { id: string }).id;
  }

  async function seedActivity(label: string): Promise<Seed> {
    const user = await registerTestUser(app, label);
    const disponibleId = await post(user, 'funds', {
      name: 'Disponible A',
      classification: 'available',
      countsForRunway: true,
    });
    const reservaId = await post(user, 'funds', {
      name: 'Reserva A',
      classification: 'reserve',
      countsForRunway: false,
    });
    const sueldoCategoryId = await post(user, 'categories', {
      name: 'Sueldo',
      type: 'income',
    });
    const superCategoryId = await post(user, 'categories', {
      name: 'Super',
      type: 'expense',
    });
    const sueldoId = await post(user, 'transactions', {
      fundId: disponibleId,
      categoryId: sueldoCategoryId,
      type: 'income',
      amount: '1000000',
      occurredOn: '2026-06-01',
      description: 'Sueldo junio',
    });
    const superId = await post(user, 'transactions', {
      fundId: disponibleId,
      categoryId: superCategoryId,
      type: 'expense',
      amount: '42000',
      occurredOn: '2026-06-03',
      description: 'Super semana',
    });
    const ahorroId = await post(user, 'transfers', {
      fromFundId: disponibleId,
      toFundId: reservaId,
      amount: '200000',
      occurredOn: '2026-06-04',
      note: 'Ahorro',
    });
    const farmaciaId = await post(user, 'transactions', {
      fundId: reservaId,
      categoryId: superCategoryId,
      type: 'expense',
      amount: '15000',
      occurredOn: '2026-06-05',
      description: 'Farmacia',
    });
    return {
      user,
      disponibleId,
      reservaId,
      sueldoCategoryId,
      superCategoryId,
      sueldoId,
      superId,
      ahorroId,
      farmaciaId,
    };
  }

  async function activity(
    user: TestUser,
    query: Record<string, string | number> = {},
  ): Promise<ActivityBody> {
    const res = await request(app.getHttpServer())
      .get(`/${GLOBAL_PREFIX}/activity`)
      .query(query)
      .set('Authorization', auth(user))
      .expect(200);
    return res.body as ActivityBody;
  }

  const superRowOccurredOn = (body: ActivityBody) => body.data[2].occurredOn;
  const ids = (body: ActivityBody) => body.data.map((r) => r.id);

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    seedA = await seedActivity('activity-a');

    userB = await registerTestUser(app, 'activity-b');
    const fundB = await post(userB, 'funds', {
      name: 'Disponible B',
      classification: 'available',
      countsForRunway: true,
    });
    const catB = await post(userB, 'categories', {
      name: 'Sueldo B',
      type: 'income',
    });
    bIncomeId = await post(userB, 'transactions', {
      fundId: fundB,
      categoryId: catB,
      type: 'income',
      amount: '5000',
      occurredOn: '2026-06-02',
      description: 'Ingreso B',
    });
  });

  afterAll(async () => {
    await deleteTestUsers(dataSource, [seedA.user.userId, userB.userId]);
    await app.close();
  });

  it('lista transacciones y transferencias ordenadas por fecha descendente', async () => {
    const body = await activity(seedA.user);

    expect(ids(body)).toEqual([
      seedA.farmaciaId,
      seedA.ahorroId,
      seedA.superId,
      seedA.sueldoId,
    ]);
    // occurredOn llega como Date serializada (ISO con hora, depende de la zona
    // horaria del servidor), no como 'YYYY-MM-DD'; se fija solo el formato.
    expect(superRowOccurredOn(body)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(body.total).toBe(4);
    expect(body.page).toBe(1);
    expect(body.limit).toBe(20);

    const superRow = body.data[2];
    expect(superRow).toMatchObject({
      type: 'transaction',
      subtype: 'expense',
      amount: '42000',
      amountFormatted: '$42.000',
      currency: 'CLP',
      description: 'Super semana',
      fundId: seedA.disponibleId,
      categoryId: seedA.superCategoryId,
    });
  });

  it('pagina con limit y page', async () => {
    const body = await activity(seedA.user, { limit: 2, page: 2 });

    expect(ids(body)).toEqual([seedA.superId, seedA.sueldoId]);
    expect(body.total).toBe(4);
    expect(body.page).toBe(2);
    expect(body.limit).toBe(2);
    expect(body.data[1]).toMatchObject({
      amount: '1000000',
      amountFormatted: '$1.000.000',
    });
  });

  it('filtra por type=transfer', async () => {
    const body = await activity(seedA.user, { type: 'transfer' });

    expect(ids(body)).toEqual([seedA.ahorroId]);
    expect(body.total).toBe(1);
    expect(body.data[0]).toMatchObject({
      type: 'transfer',
      amount: '200000',
      amountFormatted: '$200.000',
      fromFundId: seedA.disponibleId,
      toFundId: seedA.reservaId,
      note: 'Ahorro',
    });
  });

  it('filtra por subtype=expense', async () => {
    const body = await activity(seedA.user, { subtype: 'expense' });

    expect(ids(body)).toEqual([seedA.farmaciaId, seedA.superId]);
    expect(body.total).toBe(2);
    expect(body.data[0]).toMatchObject({
      amount: '15000',
      amountFormatted: '$15.000',
    });
  });

  it('filtra por fundId incluyendo transferencias desde o hacia el fondo', async () => {
    const reserva = await activity(seedA.user, { fundId: seedA.reservaId });
    expect(ids(reserva)).toEqual([seedA.farmaciaId, seedA.ahorroId]);
    expect(reserva.total).toBe(2);
    expect(reserva.data[1].amountFormatted).toBe('$200.000');

    const disponible = await activity(seedA.user, {
      fundId: seedA.disponibleId,
    });
    expect(ids(disponible)).toEqual([
      seedA.ahorroId,
      seedA.superId,
      seedA.sueldoId,
    ]);
  });

  it('filtra por categoryId, q, from y to', async () => {
    const byCategory = await activity(seedA.user, {
      categoryId: seedA.sueldoCategoryId,
    });
    expect(ids(byCategory)).toEqual([seedA.sueldoId]);
    expect(byCategory.total).toBe(1);
    expect(byCategory.data[0]).toMatchObject({
      amount: '1000000',
      amountFormatted: '$1.000.000',
    });

    const byQ = await activity(seedA.user, { q: 'farmacia' });
    expect(ids(byQ)).toEqual([seedA.farmaciaId]);
    expect(byQ.data[0].amountFormatted).toBe('$15.000');

    // q tambien busca en la nota de las transferencias
    const byNote = await activity(seedA.user, { q: 'ahorro' });
    expect(ids(byNote)).toEqual([seedA.ahorroId]);

    const byFrom = await activity(seedA.user, { from: '2026-06-04' });
    expect(ids(byFrom)).toEqual([seedA.farmaciaId, seedA.ahorroId]);
    expect(byFrom.data[1].amountFormatted).toBe('$200.000');

    const byTo = await activity(seedA.user, { to: '2026-06-03' });
    expect(ids(byTo)).toEqual([seedA.superId, seedA.sueldoId]);
    expect(byTo.data[0].amountFormatted).toBe('$42.000');

    const byRange = await activity(seedA.user, {
      from: '2026-06-03',
      to: '2026-06-04',
    });
    expect(ids(byRange)).toEqual([seedA.ahorroId, seedA.superId]);
    expect(byRange.total).toBe(2);
  });

  it('no mezcla usuarios', async () => {
    const body = await activity(userB);

    expect(ids(body)).toEqual([bIncomeId]);
    expect(body.total).toBe(1);
    expect(body.data[0]).toMatchObject({
      amount: '5000',
      amountFormatted: '$5.000',
      description: 'Ingreso B',
    });
    expect(ids(body)).not.toContain(seedA.sueldoId);
  });
});
