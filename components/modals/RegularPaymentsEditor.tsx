import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Repeat,
  Trash2
} from 'lucide-react';
import { CashFlowItem, RecurringFrequency, RecurringPayment } from '../../types';
import {
  EXPENSE_CATEGORIES,
  formatCompactK,
  generateRecurringDates,
  getRecurringFrequencyLabel,
  INCOME_CATEGORIES,
  MAX_RECURRING_OCCURRENCES,
  RECURRING_FREQUENCY_OPTIONS
} from '../../services/cashFlowExcelService';

interface RegularPaymentsEditorProps {
  idPrefix: string;
  recurringPayments: RecurringPayment[];
  incomes: CashFlowItem[];
  expenses: CashFlowItem[];
  defaultStartDate?: string; // YYYY-MM-DD
  onChangeRecurringPayments: (next: RecurringPayment[]) => void;
}

const addMonthsISO = (isoDate: string, monthsToAdd: number): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  const now = new Date();
  const baseYear = match ? Number(match[1]) : now.getFullYear();
  const baseMonthIdx = match ? Number(match[2]) - 1 : now.getMonth();
  const baseDay = match ? Number(match[3]) : now.getDate();

  const totalMonths = baseYear * 12 + baseMonthIdx + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(baseDay, maxDay);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
};

export const RegularPaymentsEditor: React.FC<RegularPaymentsEditorProps> = ({
  idPrefix,
  recurringPayments,
  incomes,
  expenses,
  defaultStartDate,
  onChangeRecurringPayments
}) => {
  const todayISO = new Date().toISOString().split('T')[0];
  const initialStart = defaultStartDate && /^\d{4}-\d{2}-\d{2}$/.test(defaultStartDate)
    ? defaultStartDate
    : todayISO;

  // Count how many generated occurrences per schedule are already marked Paid
  const paidCountBySchedule = useMemo(() => {
    const counts = new Map<string, number>();
    [...incomes, ...expenses].forEach(item => {
      if (item?.recurringPaymentId && item.status === 'paid') {
        counts.set(item.recurringPaymentId, (counts.get(item.recurringPaymentId) || 0) + 1);
      }
    });
    return counts;
  }, [incomes, expenses]);

  // Aggregate summary across all active schedules
  const scheduleSummary = useMemo(() => {
    let totalOccurrences = 0;
    let totalIncome = 0;
    let totalExpense = 0;

    recurringPayments.forEach(sched => {
      const { dates, invalidRange } = generateRecurringDates(
        sched.startDate,
        sched.endDate,
        sched.frequency
      );
      if (invalidRange || dates.length === 0) return;
      const amt = Number(sched.amount) || 0;
      totalOccurrences += dates.length;
      if (sched.type === 'income') {
        totalIncome += amt * dates.length;
      } else {
        totalExpense += amt * dates.length;
      }
    });

    return { totalOccurrences, totalIncome, totalExpense };
  }, [recurringPayments]);

  const handleAddSchedule = (type: 'expense' | 'income' = 'expense') => {
    const newSchedule: RecurringPayment = {
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      descriptor: '',
      category: type === 'income' ? 'Rental' : 'Holding Cost',
      amount: 0,
      gstType: 'INC',
      frequency: 'monthly',
      startDate: initialStart,
      endDate: addMonthsISO(initialStart, 11)
    };
    onChangeRecurringPayments([...recurringPayments, newSchedule]);
  };

  const handleUpdateSchedule = (id: string, updates: Partial<RecurringPayment>) => {
    onChangeRecurringPayments(
      recurringPayments.map(sched => {
        if (sched.id !== id) return sched;
        const next = { ...sched, ...updates };
        // If user switched flow type and category was still the default of the previous type, update category sensibly
        if (updates.type && updates.type !== sched.type) {
          if (updates.type === 'income' && (sched.category === 'Holding Cost' || !sched.category)) {
            next.category = 'Rental';
          } else if (updates.type === 'expense' && (sched.category === 'Rental' || !sched.category)) {
            next.category = 'Holding Cost';
          }
        }
        return next;
      })
    );
  };

  const handleRemoveSchedule = (id: string) => {
    onChangeRecurringPayments(recurringPayments.filter(sched => sched.id !== id));
  };

  return (
    <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-slate-900 font-bold text-xs uppercase tracking-wider">
            <Repeat size={15} className="text-indigo-600 shrink-0" />
            <span>Regular Payments (Recurring Cash Flow)</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure recurring income or expenses with start and end dates. Generated payments sync into the unified cash flow projections above.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleAddSchedule('expense')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus size={14} />
          <span>Add Regular Payment</span>
        </button>
      </div>

      {/* Quiet Unboxed Summary Strip */}
      {recurringPayments.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span className="font-semibold text-slate-800">
            {recurringPayments.length} {recurringPayments.length === 1 ? 'schedule' : 'schedules'}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            {scheduleSummary.totalOccurrences} projected {scheduleSummary.totalOccurrences === 1 ? 'payment' : 'payments'}
          </span>
          {scheduleSummary.totalIncome > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-semibold text-emerald-700">
                Income +{formatCompactK(scheduleSummary.totalIncome)}
              </span>
            </>
          )}
          {scheduleSummary.totalExpense > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-semibold text-rose-700">
                Expenses -{formatCompactK(scheduleSummary.totalExpense)}
              </span>
            </>
          )}
        </div>
      )}

      {/* Datalists for Category Autocomplete */}
      <datalist id={`${idPrefix}-rec-income-categories`}>
        {INCOME_CATEGORIES.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id={`${idPrefix}-rec-expense-categories`}>
        {EXPENSE_CATEGORIES.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {/* Schedule Rows */}
      {recurringPayments.length > 0 ? (
        <div className="space-y-3">
          {recurringPayments.map((sched, idx) => {
            const { dates, capped, invalidRange } = generateRecurringDates(
              sched.startDate,
              sched.endDate,
              sched.frequency
            );
            const totalAmount = (Number(sched.amount) || 0) * dates.length;
            const paidCount = paidCountBySchedule.get(sched.id) || 0;
            const isIncome = sched.type === 'income';
            const datalistId = isIncome
              ? `${idPrefix}-rec-income-categories`
              : `${idPrefix}-rec-expense-categories`;

            return (
              <div
                key={sched.id || idx}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-3.5 space-y-3 transition-colors"
              >
                {/* Row 1: Type Switcher, Descriptor, Category, Remove */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-3">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      Flow Type
                    </label>
                    <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                      <button
                        type="button"
                        onClick={() => handleUpdateSchedule(sched.id, { type: 'expense' })}
                        className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                          !isIncome
                            ? 'bg-white text-rose-700 border border-slate-200'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <ArrowUpRight size={12} />
                        <span>Expense</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateSchedule(sched.id, { type: 'income' })}
                        className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                          isIncome
                            ? 'bg-white text-emerald-700 border border-slate-200'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <ArrowDownLeft size={12} />
                        <span>Income</span>
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-5">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      Descriptor
                    </label>
                    <input
                      type="text"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-semibold outline-none focus:border-indigo-500"
                      value={sched.descriptor}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, { descriptor: e.target.value })
                      }
                      placeholder={
                        isIncome
                          ? 'e.g. Interim Rental Income, Management Fee'
                          : 'e.g. Facility Interest, Council Rates, Site Security'
                      }
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      Category
                    </label>
                    <input
                      list={datalistId}
                      type="text"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-medium outline-none focus:border-indigo-500"
                      value={sched.category}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, { category: e.target.value })
                      }
                      placeholder={isIncome ? 'e.g. Rental' : 'e.g. Holding Cost'}
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveSchedule(sched.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Remove regular payment schedule and its projected entries"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Row 2: Amount, GST, Frequency, Start Date, End Date */}
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end pt-2.5 border-t border-slate-100">
                  <div className="col-span-1 sm:col-span-3">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[9px] font-bold text-slate-400 uppercase">
                        Amount ($)
                      </label>
                      {Number(sched.amount) > 0 && (
                        <span
                          className={`text-[10px] font-bold tabular-nums ${
                            isIncome ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatCompactK(Number(sched.amount))}
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      className={`w-full bg-white border rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none focus:border-indigo-500 ${
                        isIncome
                          ? 'border-emerald-200 text-emerald-900'
                          : 'border-rose-200 text-rose-900'
                      }`}
                      value={sched.amount === 0 ? '' : sched.amount}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, {
                          amount: parseFloat(e.target.value) || 0
                        })
                      }
                      placeholder="0"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-1">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      GST
                    </label>
                    <select
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-1 py-1.5 text-xs text-slate-800 font-bold outline-none focus:border-indigo-500 cursor-pointer"
                      value={sched.gstType || 'INC'}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, {
                          gstType: e.target.value as 'INC' | 'EX'
                        })
                      }
                    >
                      <option value="INC">INC</option>
                      <option value="EX">EX</option>
                    </select>
                  </div>

                  <div className="col-span-2 sm:col-span-3">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      Frequency
                    </label>
                    <select
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-semibold outline-none focus:border-indigo-500 cursor-pointer"
                      value={sched.frequency}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, {
                          frequency: e.target.value as RecurringFrequency
                        })
                      }
                    >
                      {RECURRING_FREQUENCY_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-1 sm:col-span-2">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-800 font-semibold tabular-nums outline-none focus:border-indigo-500"
                      value={sched.startDate}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, { startDate: e.target.value })
                      }
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[9px] font-bold text-slate-400 uppercase mb-1">
                      End Date
                    </label>
                    <input
                      type="date"
                      className={`w-full bg-slate-50 border rounded-lg px-2 py-1.5 text-xs font-semibold tabular-nums outline-none focus:border-indigo-500 ${
                        invalidRange
                          ? 'border-rose-300 text-rose-700 bg-rose-50/40'
                          : 'border-slate-200 text-slate-800'
                      }`}
                      value={sched.endDate}
                      onChange={e =>
                        handleUpdateSchedule(sched.id, { endDate: e.target.value })
                      }
                    />
                  </div>
                </div>

                {/* Row 3: Live Projection Metadata / Validation */}
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {invalidRange ? (
                    <span className="text-rose-700 font-semibold flex items-center gap-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      End date must be on or after the start date.
                    </span>
                  ) : dates.length === 0 ? (
                    <span className="text-slate-400">
                      Set both start and end dates to project payments.
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600 tabular-nums">
                      <span className="font-semibold text-slate-800">
                        {getRecurringFrequencyLabel(sched.frequency)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span>
                        {dates.length} {dates.length === 1 ? 'payment' : 'payments'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className={`font-bold ${isIncome ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {isIncome ? '+' : '-'}${totalAmount.toLocaleString()} total
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-500">
                        {dates[0]} to {dates[dates.length - 1]}
                      </span>
                      {paidCount > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-emerald-700 font-semibold">
                            {paidCount} marked paid
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  {capped && (
                    <span className="text-amber-700 font-semibold flex items-center gap-1">
                      <AlertTriangle size={12} className="shrink-0" />
                      Capped at {MAX_RECURRING_OCCURRENCES} occurrences
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-5 bg-white border border-dashed border-slate-300 rounded-xl text-center space-y-2.5">
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No regular payments scheduled yet. Add monthly, quarterly, twice-yearly, or annual expenses and income to project them automatically into cash flow.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handleAddSchedule('expense')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus size={13} />
              <span>Add Regular Expense</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddSchedule('income')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus size={13} />
              <span>Add Regular Income</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
