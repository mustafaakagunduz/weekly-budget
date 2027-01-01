/**
 * Kullanıcının bütçe verisini ilişkisel tablolardan okur / tablolara yazar.
 *
 * İstemci tüm `AppData`yı gönderir; sunucu onu istemcideki doğrulamanın aynısıyla (sanitizeData)
 * temizler ve tek bir işlemde (transaction) kullanıcının satırlarını yeniler.
 */
import type { AppData } from '../src/types';
import { createInitialData } from '../src/lib/defaults.js';
import { sanitizeData } from '../src/lib/storage.js';
import { db } from './db.js';

/** timestamptz → "2025-01-31T09:15:00.000Z" */
const ts = (col: string) => `to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

type Row = Record<string, unknown>;
/** null değerli opsiyonel alanları siler (tipte `?:` olanlar). */
const compact = (o: Row): Row => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

export async function loadBudget(userId: string): Promise<AppData> {
  const sql = db();
  const [settings = [], fixed = [], debts = [], expenses = [], planned = []] = await sql.transaction(
    [
      sql.query(
        `select setup_completed, start_date::text as start_date, end_date::text as end_date, currency,
                monthly_salary::float8 as monthly_salary, salary_months, pay_frequency,
                extra_monthly_income::float8 as extra_monthly_income, extra_income_months,
                savings_target::float8 as savings_target, starting_balance::float8 as starting_balance, surplus_mode
           from budget_settings where user_id = $1`,
        [userId],
      ),
      sql.query(
        `select id, name, kind, amount::float8 as "amount", frequency, start_date::text as "startDate",
                end_date::text as "endDate", ${ts('created_at')} as "createdAt", ${ts('updated_at')} as "updatedAt"
           from fixed_expenses where user_id = $1 order by created_at, id`,
        [userId],
      ),
      sql.query(
        `select id, name, kind, installment_amount::float8 as "installmentAmount", total_installments as "totalInstallments",
                remaining_installments as "remainingInstallments", next_payment_date::text as "nextPaymentDate", frequency,
                end_date::text as "endDate", category, purchased_on::text as "purchaseDate", ${ts('created_at')} as "createdAt", ${ts('updated_at')} as "updatedAt"
           from debts where user_id = $1 order by created_at, id`,
        [userId],
      ),
      sql.query(
        `select id, name, amount::float8 as "amount", spent_on::text as "date", category, note,
                ${ts('created_at')} as "createdAt", ${ts('updated_at')} as "updatedAt"
           from expenses where user_id = $1 order by spent_on, created_at, id`,
        [userId],
      ),
      sql.query(
        `select id, name, amount::float8 as "amount", category, target_date::text as "targetDate", installments, note,
                ${ts('created_at')} as "createdAt", ${ts('updated_at')} as "updatedAt"
           from planned_expenses where user_id = $1 order by created_at, id`,
        [userId],
      ),
    ],
    { readOnly: true },
  );

  const s = settings[0];
  if (!s) return createInitialData();
  return sanitizeData({
    setupCompleted: s.setup_completed,
    settings: {
      startDate: s.start_date,
      endDate: s.end_date,
      currency: s.currency,
      income: {
        monthlySalary: s.monthly_salary,
        salaryMonths: s.salary_months,
        payFrequency: s.pay_frequency,
        extraMonthlyIncome: s.extra_monthly_income,
        extraIncomeMonths: s.extra_income_months,
      },
      savingsTarget: s.savings_target,
      startingBalance: s.starting_balance,
      surplusMode: s.surplus_mode,
    },
    fixed: fixed.map(compact),
    debts: debts.map(compact),
    expenses: expenses.map(compact),
    planned: planned.map(compact),
  }).data;
}

/** Gelen veriyi doğrular ve kullanıcının tüm bütçe satırlarını tek işlemde değiştirir. */
export async function saveBudget(userId: string, raw: unknown): Promise<{ droppedItems: number }> {
  const { data, droppedItems } = sanitizeData(raw);
  const { settings: st } = data;
  // Date.parse'ın kabul ettiği her biçimi Postgres'in de anlayacağı ISO biçimine çevir.
  const iso = <T extends { createdAt: string; updatedAt: string }>(list: T[]): T[] =>
    list.map((x) => ({ ...x, createdAt: new Date(x.createdAt).toISOString(), updatedAt: new Date(x.updatedAt).toISOString() }));
  const sql = db();
  await sql.transaction([
    sql.query(
      `insert into budget_settings (user_id, setup_completed, start_date, end_date, currency, monthly_salary, salary_months,
                                    pay_frequency, extra_monthly_income, extra_income_months, savings_target, starting_balance,
                                    surplus_mode, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
       on conflict (user_id) do update set
         setup_completed = excluded.setup_completed, start_date = excluded.start_date, end_date = excluded.end_date,
         currency = excluded.currency, monthly_salary = excluded.monthly_salary, salary_months = excluded.salary_months,
         pay_frequency = excluded.pay_frequency, extra_monthly_income = excluded.extra_monthly_income,
         extra_income_months = excluded.extra_income_months, savings_target = excluded.savings_target,
         starting_balance = excluded.starting_balance, surplus_mode = excluded.surplus_mode, updated_at = now()`,
      [
        userId,
        data.setupCompleted,
        st.startDate,
        st.endDate,
        st.currency,
        st.income.monthlySalary,
        st.income.salaryMonths,
        st.income.payFrequency,
        st.income.extraMonthlyIncome,
        st.income.extraIncomeMonths,
        st.savingsTarget,
        st.startingBalance,
        st.surplusMode,
      ],
    ),

    sql.query('delete from fixed_expenses where user_id = $1', [userId]),
    sql.query(
      `insert into fixed_expenses (user_id, id, name, kind, amount, frequency, start_date, end_date, created_at, updated_at)
       select $1, x.id, x.name, x.kind, x.amount, x.frequency, x."startDate", x."endDate", x."createdAt", x."updatedAt"
         from jsonb_to_recordset($2::jsonb) as x(id text, name text, kind text, amount numeric, frequency text,
              "startDate" date, "endDate" date, "createdAt" timestamptz, "updatedAt" timestamptz)`,
      [userId, JSON.stringify(iso(data.fixed))],
    ),

    sql.query('delete from debts where user_id = $1', [userId]),
    sql.query(
      `insert into debts (user_id, id, name, kind, installment_amount, total_installments, remaining_installments,
                          next_payment_date, frequency, end_date, category, purchased_on, created_at, updated_at)
       select $1, x.id, x.name, x.kind, x."installmentAmount", x."totalInstallments", x."remainingInstallments",
              x."nextPaymentDate", x.frequency, x."endDate", x.category, x."purchaseDate", x."createdAt", x."updatedAt"
         from jsonb_to_recordset($2::jsonb) as x(id text, name text, kind text, "installmentAmount" numeric,
              "totalInstallments" integer, "remainingInstallments" integer, "nextPaymentDate" date, frequency text,
              "endDate" date, category text, "purchaseDate" date, "createdAt" timestamptz, "updatedAt" timestamptz)`,
      [userId, JSON.stringify(iso(data.debts))],
    ),

    sql.query('delete from expenses where user_id = $1', [userId]),
    sql.query(
      `insert into expenses (user_id, id, name, amount, spent_on, category, note, created_at, updated_at)
       select $1, x.id, x.name, x.amount, x.date, x.category, x.note, x."createdAt", x."updatedAt"
         from jsonb_to_recordset($2::jsonb) as x(id text, name text, amount numeric, date date, category text, note text,
              "createdAt" timestamptz, "updatedAt" timestamptz)`,
      [userId, JSON.stringify(iso(data.expenses))],
    ),

    sql.query('delete from planned_expenses where user_id = $1', [userId]),
    sql.query(
      `insert into planned_expenses (user_id, id, name, amount, category, target_date, installments, note, created_at, updated_at)
       select $1, x.id, x.name, x.amount, x.category, x."targetDate", x.installments, x.note, x."createdAt", x."updatedAt"
         from jsonb_to_recordset($2::jsonb) as x(id text, name text, amount numeric, category text, "targetDate" date,
              installments integer, note text, "createdAt" timestamptz, "updatedAt" timestamptz)`,
      [userId, JSON.stringify(iso(data.planned))],
    ),
  ]);
  return { droppedItems };
}
