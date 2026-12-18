import type { INestApplication } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  createTestApp,
  deleteTestUsers,
  GLOBAL_PREFIX,
  registerTestUser,
} from './utils/test-app';

interface FundBody {
  id: string;
  name: string;
  frameworkSlot: string | null;
  archivedAt: string | null;
  isOperative: boolean;
}

interface TransactionBody {
  id: string;
  fundId: string;
  amount: string;
  description: string | null;
}

describe('Fund lifecycle characterization (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let accessToken: string;
  let userId: string;
  let categoryId: string;

  const auth = () => ({ Authorization: `Bearer ${accessToken}` });
  const url = (path: string) => `/${GLOBAL_PREFIX}${path}`;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    ({ accessToken, userId } = await registerTestUser(app, 'funds-lifecycle'));
    const category = await request(app.getHttpServer())
      .post(url('/categories'))
      .set(auth())
      .send({ name: 'Categoria ciclo', type: 'expense' })
      .expect(201);
    categoryId = (category.body as { id: string }).id;
  });

  afterAll(async () => {
    await deleteTestUsers(dataSource, [userId]);
    await app.close();
  });

  async function createFund(name: string): Promise<FundBody> {
    const res = await request(app.getHttpServer())
      .post(url('/funds'))
      .set(auth())
      .send({ name, classification: 'available' })
      .expect(201);
    return res.body as FundBody;
  }

  async function deleteFund(id: string): Promise<void> {
    await request(app.getHttpServer())
      .delete(url(`/funds/${id}`))
      .set(auth())
      .expect(200);
  }

  async function listFunds(includeArchived: boolean): Promise<FundBody[]> {
    const res = await request(app.getHttpServer())
      .get(url(`/funds${includeArchived ? '?includeArchived=true' : ''}`))
      .set(auth())
      .expect(200);
    return res.body as FundBody[];
  }

  function postTransaction(fundId: string, amount: string) {
    return request(app.getHttpServer())
      .post(url('/transactions'))
      .set(auth())
      .send({
        fundId,
        categoryId,
        type: 'expense',
        amount,
        occurredOn: '2026-06-01',
        description: 'original',
      });
  }

  async function netWorthTotal(): Promise<string> {
    const res = await request(app.getHttpServer())
      .get(url('/reports/net-worth'))
      .set(auth())
      .expect(200);
    return (res.body as { total: string }).total;
  }

  it('DELETE oculta el fondo de GET /funds y lo muestra con includeArchived', async () => {
    const fund = await createFund('Ciclo oculto');

    await deleteFund(fund.id);

    expect((await listFunds(false)).some((f) => f.id === fund.id)).toBe(false);
    const archived = (await listFunds(true)).find((f) => f.id === fund.id);
    expect(archived).toBeDefined();
    expect(archived?.archivedAt).not.toBeNull();
    expect(archived?.isOperative).toBe(false);
  });

  it('un fondo eliminado conserva sus movimientos en /reports/net-worth', async () => {
    const fund = await createFund('Ciclo patrimonio');
    await request(app.getHttpServer())
      .post(url('/transactions'))
      .set(auth())
      .send({
        fundId: fund.id,
        categoryId: (
          (
            await request(app.getHttpServer())
              .post(url('/categories'))
              .set(auth())
              .send({ name: 'Ingreso ciclo', type: 'income' })
              .expect(201)
          ).body as { id: string }
        ).id,
        type: 'income',
        amount: '123400',
        occurredOn: '2026-06-01',
      })
      .expect(201);

    const before = await netWorthTotal();
    await deleteFund(fund.id);
    const after = await netWorthTotal();

    expect(BigInt(before)).toBeGreaterThanOrEqual(123400n);
    expect(after).toBe(before);
  });

  it('se puede crear un fondo activo con el nombre de uno eliminado', async () => {
    const original = await createFund('Ciclo repetido');
    await deleteFund(original.id);

    const replacement = await createFund('Ciclo repetido');

    expect(replacement.id).not.toBe(original.id);
    expect(replacement.archivedAt).toBeNull();
    const active = (await listFunds(false)).filter(
      (f) => f.name === 'Ciclo repetido',
    );
    expect(active.map((f) => f.id)).toEqual([replacement.id]);
  });

  it('cambiar de framework archiva los fondos del anterior y volver los reactiva', async () => {
    const switchTo = (framework: string) =>
      request(app.getHttpServer())
        .put(url('/health/profile'))
        .set(auth())
        .send({ framework })
        .expect(200);
    const frameworkFunds = async (archived: boolean) =>
      (await listFunds(true)).filter(
        (f) => f.frameworkSlot !== null && (f.archivedAt !== null) === archived,
      );

    await switchTo('50_30_20');
    const firstActive = await frameworkFunds(false);
    expect(firstActive.length).toBeGreaterThan(0);
    const firstIds = new Set(firstActive.map((f) => f.id));

    await switchTo('jars_eker');
    const archivedAfterSwitch = await frameworkFunds(true);
    for (const id of firstIds) {
      const fund = archivedAfterSwitch.find((f) => f.id === id);
      expect(fund).toBeDefined();
      expect(fund?.isOperative).toBe(false);
    }
    expect((await frameworkFunds(false)).some((f) => firstIds.has(f.id))).toBe(
      false,
    );

    await switchTo('50_30_20');
    const reactivated = await frameworkFunds(false);
    for (const id of firstIds) {
      expect(reactivated.some((f) => f.id === id)).toBe(true);
    }
  });

  it('hoy la API acepta una transacción nueva en un fondo eliminado', async () => {
    const fund = await createFund('Ciclo tx nueva');
    await deleteFund(fund.id);

    const res = await postTransaction(fund.id, '500').expect(201);

    expect((res.body as TransactionBody).fundId).toBe(fund.id);
  });

  it('editar una transacción existente de un fondo eliminado enviando el mismo fundId funciona', async () => {
    const fund = await createFund('Ciclo tx editar');
    const created = await postTransaction(fund.id, '700').expect(201);
    const txId = (created.body as TransactionBody).id;
    await deleteFund(fund.id);

    const res = await request(app.getHttpServer())
      .patch(url(`/transactions/${txId}`))
      .set(auth())
      .send({ fundId: fund.id, amount: '900', description: 'editada' })
      .expect(200);

    const body = res.body as TransactionBody;
    expect(body.fundId).toBe(fund.id);
    expect(body.amount).toBe('900');
    expect(body.description).toBe('editada');
  });
});
