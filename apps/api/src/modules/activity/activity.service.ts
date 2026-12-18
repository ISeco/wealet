import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { formatMoney } from '../../common/money/money';
import { ActivityQueryDto } from './dto/activity-query.dto';

export interface ActivityItem {
  type: 'transaction' | 'transfer';
  id: string;
  amount: string;
  amountFormatted: string;
  currency: string;
  occurredOn: string;
  createdAt: Date;
  // patrimonio total después de este movimiento (CLP, unidad mínima)
  netWorthAfter: string;
  // transaction-specific
  description?: string | null;
  subtype?: 'income' | 'expense';
  fundId?: string;
  categoryId?: string;
  source?: 'manual' | 'import';
  updatedAt?: Date;
  originalAmount?: string | null;
  originalCurrency?: string | null;
  exchangeRate?: string | null;
  // transfer-specific
  fromFundId?: string;
  toFundId?: string;
  note?: string | null;
}

export interface PaginatedActivity {
  data: ActivityItem[];
  total: number;
  page: number;
  limit: number;
}

// Raw row returned by the activity query (snake_case from Postgres)
interface RawActivityRow {
  type: 'transaction' | 'transfer';
  id: string;
  amount: string;
  currency: string;
  occurred_on: string;
  description: string | null;
  subtype: string | null;
  fund_id: string | null;
  category_id: string | null;
  from_fund_id: string | null;
  to_fund_id: string | null;
  source: string | null;
  created_at: Date;
  updated_at: Date | null;
  original_amount: string | null;
  original_currency: string | null;
  exchange_rate: string | null;
  net_worth_after: string;
}

// Patrimonio acumulado: la ventana corre sobre TODOS los movimientos del
// usuario (sin filtros) y los filtros se aplican después, así netWorthAfter no
// depende del filtro ni de la página. Ingreso +amount, gasto -amount,
// transferencia 0 (mueve dinero entre fondos propios).
const ACTIVITY_CTE = `
  WITH movements AS (
    SELECT
      'transaction'::text     AS type,
      id,
      amount::text,
      currency,
      occurred_on,
      description,
      type::text              AS subtype,
      fund_id,
      category_id,
      NULL::uuid              AS from_fund_id,
      NULL::uuid              AS to_fund_id,
      source::text,
      created_at,
      updated_at,
      original_amount::text,
      original_currency,
      exchange_rate::text,
      CASE WHEN type = 'income' THEN amount ELSE -amount END AS delta
    FROM transactions
    WHERE user_id = $1
    UNION ALL
    SELECT
      'transfer'::text        AS type,
      id,
      amount::text,
      currency,
      occurred_on,
      note                    AS description,
      NULL::text              AS subtype,
      NULL::uuid              AS fund_id,
      NULL::uuid              AS category_id,
      from_fund_id,
      to_fund_id,
      NULL::text              AS source,
      created_at,
      NULL::timestamptz       AS updated_at,
      NULL::text              AS original_amount,
      NULL::text              AS original_currency,
      NULL::text              AS exchange_rate,
      0::bigint               AS delta
    FROM transfers
    WHERE user_id = $1
  ),
  ranked AS (
    SELECT
      *,
      SUM(delta) OVER (
        ORDER BY occurred_on, created_at, id
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
      )::text AS net_worth_after
    FROM movements
  ),
  filtered AS (
    SELECT *
    FROM ranked
    WHERE ($2::date IS NULL OR occurred_on >= $2::date)
      AND ($3::date IS NULL OR occurred_on <= $3::date)
      AND ($4::text IS NULL OR description ILIKE '%' || $4 || '%')
      AND ($5::text IS NULL OR type = $5)
      AND ($6::text IS NULL OR (type = 'transaction' AND subtype = $6))
      AND ($7::uuid IS NULL
        OR (type = 'transaction' AND fund_id = $7::uuid)
        OR (type = 'transfer'
          AND (from_fund_id = $7::uuid OR to_fund_id = $7::uuid)))
      AND ($8::uuid IS NULL
        OR (type = 'transaction' AND category_id = $8::uuid))
  )
`;

@Injectable()
export class ActivityService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findAll(
    userId: string,
    query: ActivityQueryDto,
  ): Promise<PaginatedActivity> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const params = [
      userId,
      query.from ?? null,
      query.to ?? null,
      query.q ?? null,
      query.type ?? null,
      query.subtype ?? null,
      query.fundId ?? null,
      query.categoryId ?? null,
    ];

    const [rows, countRows] = (await Promise.all([
      this.dataSource.query(
        `${ACTIVITY_CTE} SELECT * FROM filtered ORDER BY occurred_on DESC, created_at DESC, id DESC LIMIT $9 OFFSET $10`,
        [...params, limit, offset],
      ),
      this.dataSource.query(
        `${ACTIVITY_CTE} SELECT COUNT(*)::text AS total FROM filtered`,
        params,
      ),
    ])) as [RawActivityRow[], [{ total: string }]];
    const [{ total }] = countRows;

    return {
      data: rows.map((row) => this.toActivityItem(row)),
      total: parseInt(total, 10),
      page,
      limit,
    };
  }

  private toActivityItem(row: RawActivityRow): ActivityItem {
    const base = {
      type: row.type,
      id: row.id,
      amount: row.amount,
      amountFormatted: formatMoney(row.amount, row.currency),
      currency: row.currency,
      occurredOn: row.occurred_on,
      createdAt: row.created_at,
      netWorthAfter: row.net_worth_after,
    };

    if (row.type === 'transfer') {
      return {
        ...base,
        fromFundId: row.from_fund_id!,
        toFundId: row.to_fund_id!,
        note: row.description,
      };
    }

    return {
      ...base,
      description: row.description,
      subtype: row.subtype as 'income' | 'expense',
      fundId: row.fund_id!,
      categoryId: row.category_id!,
      source: row.source as 'manual' | 'import',
      updatedAt: row.updated_at ?? undefined,
      originalAmount: row.original_amount,
      originalCurrency: row.original_currency,
      exchangeRate: row.exchange_rate,
    };
  }
}
