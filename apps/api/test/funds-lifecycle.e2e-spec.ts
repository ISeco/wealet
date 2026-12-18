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
  archiveReason: 'deleted' | 'archived' | 'framework_switch' | null;
  isOperative: boolean;
  balance: string;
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
  let otherAccessToken: string;
  let otherUserId: string;

  const auth = () => ({ Authorization: `Bearer ${accessToken}` });
  const url = (path: string) => `/${GLOBAL_PREFIX}${path}`;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    ({ accessToken, userId } = await registerTestUser(app, 'funds-lifecycle'));
    categoryId = await createCategory('Categoria ciclo', 'expense');
    ({ accessToken: otherAccessToken, userId: otherUserId } =
      await registerTestUser(app, 'funds-lifecycle-other'));
  });

  afterAll(async () => {
    await deleteTestUsers(dataSource, [userId, otherUserId]);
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

  async function createCategory(
    name: string,
    type: 'income' | 'expense',
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post(url('/categories'))
      .set(auth())
      .send({ name, type })
      .expect(201);
    return (res.body as { id: string }).id;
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

  function archiveFund(id: string, token = accessToken) {
    return request(app.getHttpServer())
      .post(url(`/funds/${id}/archive`))
      .set({ Authorization: `Bearer ${token}` });
  }

  function restoreFund(id: string, token = accessToken) {
    return request(app.getHttpServer())
      .post(url(`/funds/${id}/restore`))
      .set({ Authorization: `Bearer ${token}` });
  }

  async function listArchivedFunds(): Promise<FundBody[]> {
    const res = await request(app.getHttpServer())
      .get(url('/funds?status=archived'))
      .set(auth())
      .expect(200);
    return res.body as FundBody[];
  }

  function switchFramework(framework: string) {
    return request(app.getHttpServer())
      .put(url('/health/profile'))
      .set(auth())
      .send({ framework })
      .expect(200);
  }

  async function activeFrameworkFund(): Promise<FundBody> {
    const fund = (await listFunds(false)).find((f) => f.frameworkSlot !== null);
    if (!fund) {
      throw new Error('expected an active framework fund');
    }
    return fund;
  }

  async function fundIncome(fundId: string, amount: string): Promise<void> {
    const incomeCategoryId = await createCategory(
      `Ingreso ${fundId.slice(0, 8)}`,
      'income',
    );
    await request(app.getHttpServer())
      .post(url('/transactions'))
      .set(auth())
      .send({
        fundId,
        categoryId: incomeCategoryId,
        type: 'income',
        amount,
        occurredOn: '2026-06-01',
      })
      .expect(201);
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
    const baseline = BigInt(await netWorthTotal());
    const fund = await createFund('Ciclo patrimonio');
    const incomeCategoryId = await createCategory('Ingreso ciclo', 'income');
    await request(app.getHttpServer())
      .post(url('/transactions'))
      .set(auth())
      .send({
        fundId: fund.id,
        categoryId: incomeCategoryId,
        type: 'income',
        amount: '123400',
        occurredOn: '2026-06-01',
      })
      .expect(201);

    const before = BigInt(await netWorthTotal());
    expect(before - baseline).toBe(123400n);

    await deleteFund(fund.id);
    const after = BigInt(await netWorthTotal());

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
      expect(fund?.archivedAt).not.toBeNull();
      expect(fund?.isOperative).toBe(false);
    }
    expect((await frameworkFunds(false)).some((f) => firstIds.has(f.id))).toBe(
      false,
    );

    await switchTo('50_30_20');
    const reactivated = await frameworkFunds(false);
    for (const id of firstIds) {
      const fund = reactivated.find((f) => f.id === id);
      expect(fund).toBeDefined();
      expect(fund?.archivedAt).toBeNull();
    }
  });

  it('una transacción nueva en un fondo eliminado devuelve 409 Fund is archived', async () => {
    const fund = await createFund('Ciclo tx nueva');
    await deleteFund(fund.id);

    const res = await postTransaction(fund.id, '500').expect(409);

    expect((res.body as { message: string }).message).toBe('Fund is archived');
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

  describe('archivar y restaurar', () => {
    it('archive pone motivo archived, lo saca de GET /funds y lo lista en ?status=archived con su saldo y en el patrimonio', async () => {
      const fund = await createFund('Archivo con saldo');
      await fundIncome(fund.id, '45600');
      const before = BigInt(await netWorthTotal());

      const res = await archiveFund(fund.id).expect(200);

      const body = res.body as FundBody;
      expect(body.archiveReason).toBe('archived');
      expect(body.archivedAt).not.toBeNull();
      expect(body.isOperative).toBe(false);
      expect(body.balance).toBe('45600');
      expect((await listFunds(false)).some((f) => f.id === fund.id)).toBe(
        false,
      );
      const archived = (await listArchivedFunds()).find(
        (f) => f.id === fund.id,
      );
      expect(archived?.archiveReason).toBe('archived');
      expect(archived?.balance).toBe('45600');
      expect(BigInt(await netWorthTotal())).toBe(before);
    });

    it('?status=archived ordena por archivedAt descendente y solo trae motivo archived', async () => {
      const first = await createFund('Archivo orden 1');
      const second = await createFund('Archivo orden 2');
      await archiveFund(first.id).expect(200);
      await archiveFund(second.id).expect(200);

      const archived = await listArchivedFunds();

      expect(archived.every((f) => f.archiveReason === 'archived')).toBe(true);
      const ids = archived.map((f) => f.id);
      expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));
      const dates = archived.map((f) => Date.parse(f.archivedAt ?? ''));
      expect([...dates].sort((a, b) => b - a)).toEqual(dates);
    });

    it('?status=active se comporta igual que sin status', async () => {
      const res = await request(app.getHttpServer())
        .get(url('/funds?status=active'))
        .set(auth())
        .expect(200);

      expect((res.body as FundBody[]).map((f) => f.id)).toEqual(
        (await listFunds(false)).map((f) => f.id),
      );
    });

    it('DELETE pone motivo deleted y no aparece en ?status=archived', async () => {
      const fund = await createFund('Archivo eliminado');

      await deleteFund(fund.id);

      const all = (await listFunds(true)).find((f) => f.id === fund.id);
      expect(all?.archiveReason).toBe('deleted');
      expect((await listArchivedFunds()).some((f) => f.id === fund.id)).toBe(
        false,
      );
    });

    it('un fondo activo no tiene motivo de archivo', async () => {
      const fund = await createFund('Archivo activo');

      expect(fund.archiveReason).toBeNull();
    });

    it('archive y DELETE sobre un fondo de framework activo devuelven 409; PATCH sigue permitido', async () => {
      await switchFramework('50_30_20');
      const fund = await activeFrameworkFund();

      const archiveRes = await archiveFund(fund.id).expect(409);
      expect((archiveRes.body as { message: string }).message).toBe(
        'Framework funds cannot be deleted or archived',
      );
      const deleteRes = await request(app.getHttpServer())
        .delete(url(`/funds/${fund.id}`))
        .set(auth())
        .expect(409);
      expect((deleteRes.body as { message: string }).message).toBe(
        'Framework funds cannot be deleted or archived',
      );
      await request(app.getHttpServer())
        .patch(url(`/funds/${fund.id}`))
        .set(auth())
        .send({ color: '#123456' })
        .expect(200);

      const still = (await listFunds(false)).find((f) => f.id === fund.id);
      expect(still?.archivedAt).toBeNull();
      expect(still?.archiveReason).toBeNull();
    });

    it('cambiar de framework deja los salientes con motivo framework_switch y al volver los reactiva con motivo null', async () => {
      await switchFramework('50_30_20');
      const outgoing = (await listFunds(false)).filter(
        (f) => f.frameworkSlot !== null,
      );
      const outgoingIds = new Set(outgoing.map((f) => f.id));

      await switchFramework('jars_eker');
      const afterSwitch = (await listFunds(true)).filter((f) =>
        outgoingIds.has(f.id),
      );
      expect(afterSwitch).toHaveLength(outgoing.length);
      for (const fund of afterSwitch) {
        expect(fund.archiveReason).toBe('framework_switch');
      }
      expect(
        (await listArchivedFunds()).some((f) => outgoingIds.has(f.id)),
      ).toBe(false);

      await switchFramework('50_30_20');
      const back = (await listFunds(false)).filter((f) =>
        outgoingIds.has(f.id),
      );
      expect(back).toHaveLength(outgoing.length);
      for (const fund of back) {
        expect(fund.archivedAt).toBeNull();
        expect(fund.archiveReason).toBeNull();
      }
    });

    it('restore de un archivado lo deja activo, sin motivo, operativo y de vuelta en GET /funds', async () => {
      const fund = await createFund('Archivo restaurable');
      await archiveFund(fund.id).expect(200);

      const res = await restoreFund(fund.id).expect(200);

      const body = res.body as FundBody;
      expect(body.archivedAt).toBeNull();
      expect(body.archiveReason).toBeNull();
      expect(body.isOperative).toBe(true);
      expect((await listFunds(false)).some((f) => f.id === fund.id)).toBe(true);
      expect((await listArchivedFunds()).some((f) => f.id === fund.id)).toBe(
        false,
      );
    });

    it('restore con el nombre ocupado devuelve 409 y el fondo sigue archivado', async () => {
      const original = await createFund('Archivo nombre ocupado');
      await archiveFund(original.id).expect(200);
      await createFund('Archivo nombre ocupado');

      const res = await restoreFund(original.id).expect(409);

      expect((res.body as { message: string }).message).toBe(
        'A fund with this name already exists',
      );
      const archived = (await listArchivedFunds()).find(
        (f) => f.id === original.id,
      );
      expect(archived?.archivedAt).not.toBeNull();
      expect(archived?.archiveReason).toBe('archived');
    });

    it('restore de un eliminado o de un activo devuelve 409', async () => {
      const deleted = await createFund('Archivo no restaurable');
      await deleteFund(deleted.id);
      const active = await createFund('Archivo ya activo');

      for (const id of [deleted.id, active.id]) {
        const res = await restoreFund(id).expect(409);
        expect((res.body as { message: string }).message).toBe(
          'Only archived funds can be restored',
        );
      }
      const stillDeleted = (await listFunds(true)).find(
        (f) => f.id === deleted.id,
      );
      expect(stillDeleted?.archiveReason).toBe('deleted');
    });

    it('archive y restore sobre un fondo de otro usuario devuelven 404', async () => {
      const fund = await createFund('Archivo ajeno');

      await archiveFund(fund.id, otherAccessToken).expect(404);
      await archiveFund(fund.id).expect(200);
      await restoreFund(fund.id, otherAccessToken).expect(404);

      const archived = (await listArchivedFunds()).find(
        (f) => f.id === fund.id,
      );
      expect(archived?.archiveReason).toBe('archived');
    });
  });

  describe('movimientos en fondos archivados', () => {
    function postTransfer(fromFundId: string, toFundId: string) {
      return request(app.getHttpServer())
        .post(url('/transfers'))
        .set(auth())
        .send({
          fromFundId,
          toFundId,
          amount: '100',
          occurredOn: '2026-06-02',
        });
    }

    function patchTransaction(id: string, body: Record<string, unknown>) {
      return request(app.getHttpServer())
        .patch(url(`/transactions/${id}`))
        .set(auth())
        .send(body);
    }

    async function archivedFundWithTransaction(
      name: string,
    ): Promise<{ fund: FundBody; txId: string }> {
      const fund = await createFund(name);
      const created = await postTransaction(fund.id, '300').expect(201);
      await archiveFund(fund.id).expect(200);
      return { fund, txId: (created.body as TransactionBody).id };
    }

    it('una transacción nueva en un fondo archivado devuelve 409 Fund is archived', async () => {
      const fund = await createFund('Mov tx archivado');
      await archiveFund(fund.id).expect(200);

      const res = await postTransaction(fund.id, '500').expect(409);

      expect((res.body as { message: string }).message).toBe(
        'Fund is archived',
      );
    });

    it('una transferencia desde o hacia un fondo archivado devuelve 409 y no se registra', async () => {
      const active = await createFund('Mov transfer activo');
      await fundIncome(active.id, '10000');
      const archived = await createFund('Mov transfer archivado');
      await fundIncome(archived.id, '10000');
      await archiveFund(archived.id).expect(200);
      const before = await listFunds(true);

      for (const [from, to] of [
        [archived.id, active.id],
        [active.id, archived.id],
      ]) {
        const res = await postTransfer(from, to).expect(409);
        expect((res.body as { message: string }).message).toBe(
          'Fund is archived',
        );
      }

      const after = await listFunds(true);
      for (const id of [active.id, archived.id]) {
        expect(after.find((f) => f.id === id)?.balance).toBe(
          before.find((f) => f.id === id)?.balance,
        );
      }
    });

    it('una transferencia entre fondos activos sigue funcionando', async () => {
      const from = await createFund('Mov transfer origen');
      await fundIncome(from.id, '5000');
      const to = await createFund('Mov transfer destino');

      await postTransfer(from.id, to.id).expect(201);
    });

    it('editar una transacción de un fondo archivado sin fundId o con el mismo fundId funciona', async () => {
      const { fund, txId } = await archivedFundWithTransaction(
        'Mov editar archivado',
      );

      const withoutFund = await patchTransaction(txId, {
        description: 'sin fondo',
      }).expect(200);
      expect((withoutFund.body as TransactionBody).fundId).toBe(fund.id);

      const sameFund = await patchTransaction(txId, {
        fundId: fund.id,
        amount: '350',
      }).expect(200);
      expect((sameFund.body as TransactionBody).fundId).toBe(fund.id);
      expect((sameFund.body as TransactionBody).amount).toBe('350');
    });

    it('mover una transacción a otro fondo archivado devuelve 409 y no la cambia', async () => {
      const { fund, txId } =
        await archivedFundWithTransaction('Mov mover origen');
      const other = await createFund('Mov mover otro archivado');
      await archiveFund(other.id).expect(200);

      const res = await patchTransaction(txId, { fundId: other.id }).expect(
        409,
      );

      expect((res.body as { message: string }).message).toBe(
        'Fund is archived',
      );
      const current = await request(app.getHttpServer())
        .get(url(`/transactions/${txId}`))
        .set(auth())
        .expect(200);
      expect((current.body as TransactionBody).fundId).toBe(fund.id);
    });

    it('mover una transacción de un fondo archivado a uno activo funciona', async () => {
      const { txId } = await archivedFundWithTransaction('Mov mover a activo');
      const target = await createFund('Mov destino activo');

      const res = await patchTransaction(txId, { fundId: target.id }).expect(
        200,
      );

      expect((res.body as TransactionBody).fundId).toBe(target.id);
    });
  });
});
