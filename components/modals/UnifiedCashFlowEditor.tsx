import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  Clock,
  ExternalLink,
  Hammer,
  Plus,
  Repeat,
  Trash2
} from 'lucide-react';
import { CashFlowItem } from '../../types';
import {
  CashFlowPreset,
  detectCloseDuplicatePairs,
  DuplicateMatchPair,
  EXPENSE_CATEGORIES,
  EXPENSE_PRESETS,
  formatCompactK,
  getProjectFinancialSummary,
  getRecurringFrequencyLabel,
  INCOME_CATEGORIES,
  INCOME_PRESETS
} from '../../services/cashFlowExcelService';

interface UnifiedCashFlowEditorProps {
  idPrefix: string;
  incomes: CashFlowItem[];
  expenses: CashFlowItem[];
  builderName?: string;
  autoDeduplicatedCount?: number;
  onChangeIncomes: (next: CashFlowItem[]) => void;
  onChangeExpenses: (next: CashFlowItem[]) => void;
  onChangeBuilderName?: (next: string) => void;
}

export const UnifiedCashFlowEditor: React.FC<UnifiedCashFlowEditorProps> = ({
  idPrefix,
  incomes,
  expenses,
  builderName = '',
  autoDeduplicatedCount = 0,
  onChangeIncomes,
  onChangeExpenses,
  onChangeBuilderName
}) => {
  const [activeTab, setActiveTab] = useState<'income' | 'expenses'>('expenses');
  const [entryFilter, setEntryFilter] = useState<'all' | 'one-off' | 'recurring'>('all');

  const summary = useMemo(
    () => getProjectFinancialSummary({ incomes, expenses }),
    [incomes, expenses]
  );

  const duplicatePairs = useMemo(
    () => detectCloseDuplicatePairs(incomes, expenses),
    [incomes, expenses]
  );

  const todayISO = new Date().toISOString().split('T')[0];

  const handleAddItem = (flow: 'inflow' | 'outflow', preset?: CashFlowPreset) => {
    const newItem: CashFlowItem = {
      id: `${flow === 'inflow' ? 'inc' : 'exp'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: preset?.category || (flow === 'inflow' ? 'Sales' : 'Civil Works'),
      description: preset?.description || '',
      date: todayISO,
      amount: 0,
      gstType: 'INC',
      status: 'projected',
      link: '',
      ...(preset?.milestoneKey ? { milestoneKey: preset.milestoneKey } : {})
    };

    if (flow === 'inflow') {
      onChangeIncomes([...incomes, newItem]);
    } else {
      onChangeExpenses([...expenses, newItem]);
    }
  };

  const handleUpdateItem = (
    flow: 'inflow' | 'outflow',
    id: string,
    updates: Partial<CashFlowItem>
  ) => {
    if (flow === 'inflow') {
      onChangeIncomes(incomes.map(item => (item.id === id ? { ...item, ...updates } : item)));
    } else {
      onChangeExpenses(expenses.map(item => (item.id === id ? { ...item, ...updates } : item)));
    }
  };

  const handleRemoveItem = (flow: 'inflow' | 'outflow', id: string) => {
    if (flow === 'inflow') {
      onChangeIncomes(incomes.filter(item => item.id !== id));
    } else {
      onChangeExpenses(expenses.filter(item => item.id !== id));
    }
  };

  const handleResolveDuplicate = (
    pair: DuplicateMatchPair,
    action: 'keep_primary' | 'keep_secondary' | 'keep_both'
  ) => {
    const list = pair.flow === 'inflow' ? incomes : expenses;
    const setter = pair.flow === 'inflow' ? onChangeIncomes : onChangeExpenses;

    if (action === 'keep_primary') {
      setter(list.filter(item => item.id !== pair.secondaryItem.id));
    } else if (action === 'keep_secondary') {
      setter(list.filter(item => item.id !== pair.primaryItem.id));
    } else {
      setter(
        list.map(item =>
          item.id === pair.primaryItem.id || item.id === pair.secondaryItem.id
            ? { ...item, duplicateDismissed: true }
            : item
        )
      );
    }
  };

  const activeItems = activeTab === 'income' ? incomes : expenses;
  const activeFlow: 'inflow' | 'outflow' = activeTab === 'income' ? 'inflow' : 'outflow';
  const presets = activeTab === 'income' ? INCOME_PRESETS : EXPENSE_PRESETS;
  const datalistId = `${idPrefix}-${activeTab}-categories`;

  const activeRecurringCount = useMemo(
    () => activeItems.filter(item => Boolean(item.recurringPaymentId)).length,
    [activeItems]
  );
  const activeOneOffCount = activeItems.length - activeRecurringCount;

  const displayedItems = useMemo(() => {
    if (entryFilter === 'one-off') {
      return activeItems.filter(item => !item.recurringPaymentId);
    }
    if (entryFilter === 'recurring') {
      return activeItems.filter(item => Boolean(item.recurringPaymentId));
    }
    return activeItems;
  }, [activeItems, entryFilter]);

  return (
    <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-slate-900 font-bold text-xs uppercase tracking-wider">
            <Banknote size={15} className="text-indigo-600 shrink-0" />
            <span>Cash Flow Ledger (Unified Projections &amp; Milestones)</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Single ledger for deposits, settlement, soft/holding/build costs, sales, and progressive payments in exact dollars ($).
          </p>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
          {summary.incomeCount + summary.expenseCount} entries · Syncs to Reports &amp; Sidebar
        </span>
      </div>

      {/* Auto-Deduplication Info Notice (if legacy exact duplicates were cleaned on load) */}
      {autoDeduplicatedCount > 0 && (
        <div className="px-3.5 py-2.5 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs text-indigo-900 flex items-center justify-between gap-2">
          <span>
            Combined legacy milestone figures into this unified ledger and automatically removed{' '}
            <strong className="font-bold">{autoDeduplicatedCount}</strong> exact duplicate{' '}
            {autoDeduplicatedCount === 1 ? 'entry' : 'entries'}.
          </span>
        </div>
      )}

      {/* Inline Close-Match Duplicate Review Banner */}
      {duplicatePairs.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
              <AlertTriangle size={15} className="text-amber-600 shrink-0" />
              <span>
                {duplicatePairs.length} Possible Duplicate {duplicatePairs.length === 1 ? 'Overlap' : 'Overlaps'} Found
              </span>
            </div>
            <span className="text-[11px] text-amber-800 font-medium">
              Review to avoid double-counting
            </span>
          </div>

          <div className="space-y-2.5">
            {duplicatePairs.map(pair => {
              const primaryLabel = pair.primaryItem.milestoneKey ? 'Milestone Entry' : 'Itemized Entry';
              const secondaryLabel = pair.secondaryItem.milestoneKey ? 'Milestone Entry' : 'Second Entry';
              return (
                <div
                  key={pair.key}
                  className="bg-white border border-amber-200/80 rounded-xl p-3 space-y-2.5 text-xs"
                >
                  <div className="text-[11px] font-semibold text-amber-900">
                    {pair.reason}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        A · {primaryLabel}
                      </div>
                      <div className="font-bold text-slate-900 truncate mt-0.5">
                        {pair.primaryItem.category}
                        {pair.primaryItem.description ? ` · ${pair.primaryItem.description}` : ''}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 mt-1 tabular-nums">
                        <span>{pair.primaryItem.date || 'No date'}</span>
                        <span className="font-bold text-slate-900">
                          ${Number(pair.primaryItem.amount || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        B · {secondaryLabel}
                      </div>
                      <div className="font-bold text-slate-900 truncate mt-0.5">
                        {pair.secondaryItem.category}
                        {pair.secondaryItem.description ? ` · ${pair.secondaryItem.description}` : ''}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 mt-1 tabular-nums">
                        <span>{pair.secondaryItem.date || 'No date'}</span>
                        <span className="font-bold text-slate-900">
                          ${Number(pair.secondaryItem.amount || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleResolveDuplicate(pair, 'keep_primary')}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Keep A Only
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveDuplicate(pair, 'keep_secondary')}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-[11px] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Keep B Only
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveDuplicate(pair, 'keep_both')}
                      className="px-2.5 py-1 bg-amber-100/70 hover:bg-amber-200/70 text-amber-900 border border-amber-300 font-bold text-[11px] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Keep Both (Distinct)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Unified 4-Metric Financial Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Total Income
          </span>
          <div className="text-base font-black text-emerald-700 tabular-nums mt-0.5">
            {formatCompactK(summary.totalIncome)}
          </div>
          <span className="text-[10px] text-slate-500 tabular-nums">
            {formatCompactK(summary.paidIncome)} paid · {formatCompactK(summary.projectedIncome)} proj.
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Total Expenses
          </span>
          <div className="text-base font-black text-rose-700 tabular-nums mt-0.5">
            {formatCompactK(summary.totalExpenses)}
          </div>
          <span className="text-[10px] text-slate-500 tabular-nums">
            {formatCompactK(summary.paidExpenses)} paid · {formatCompactK(summary.projectedExpenses)} proj.
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Net Projected
          </span>
          <div
            className={`text-base font-black tabular-nums mt-0.5 ${
              summary.netProjected >= 0 ? 'text-indigo-700' : 'text-rose-700'
            }`}
          >
            {summary.netProjected >= 0 ? '+' : ''}
            {formatCompactK(summary.netProjected)}
          </div>
          <span className="text-[10px] text-slate-500 tabular-nums">
            {summary.totalIncome > 0 ? `${summary.marginPct}% projected margin` : 'Add sale / income'}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Paid Net Cash
          </span>
          <div
            className={`text-base font-black tabular-nums mt-0.5 ${
              summary.netActual >= 0 ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {summary.netActual >= 0 ? '+' : ''}
            {formatCompactK(summary.netActual)}
          </div>
          <span className="text-[10px] text-slate-500">Realized to date</span>
        </div>
      </div>

      {/* Datalists for Category Autocomplete */}
      <datalist id={`${idPrefix}-income-categories`}>
        {INCOME_CATEGORIES.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id={`${idPrefix}-expenses-categories`}>
        {EXPENSE_CATEGORIES.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {/* Two-Tab Segmented Switcher + Primary Add Action */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('expenses')}
            className={`py-1.5 px-3.5 rounded-lg flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'expenses'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowUpRight size={13} className="text-rose-600 shrink-0" />
            <span>Expenses ({expenses.length})</span>
            <span className="text-[11px] font-semibold text-rose-700 tabular-nums">
              · {formatCompactK(summary.totalExpenses)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('income')}
            className={`py-1.5 px-3.5 rounded-lg flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'income'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowDownLeft size={13} className="text-emerald-600 shrink-0" />
            <span>Income ({incomes.length})</span>
            <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
              · {formatCompactK(summary.totalIncome)}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => handleAddItem(activeFlow)}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'income'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          <Plus size={14} />
          <span>{activeTab === 'income' ? 'Add Custom Income' : 'Add Custom Expense'}</span>
        </button>
      </div>

      {/* Quick-Add Milestone Presets Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">
          Quick Add:
        </span>
        {presets.map(preset => (
          <button
            key={preset.label}
            type="button"
            onClick={() => handleAddItem(activeFlow, preset)}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={11} className="text-indigo-500" />
            <span>{preset.label}</span>
          </button>
        ))}
      </div>

      {/* Optional Appointed Builder Field (shown on Expenses tab for construction tracking) */}
      {activeTab === 'expenses' && onChangeBuilderName && (
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
          <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Hammer size={13} className="text-amber-600" />
            Appointed Builder / Contractor
          </label>
          <input
            type="text"
            className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-900 font-medium outline-none focus:border-indigo-500"
            value={builderName}
            onChange={e => onChangeBuilderName(e.target.value)}
            placeholder="Optional (e.g. Apex Master Builders)"
          />
        </div>
      )}

      {/* Optional Entry Source Filter (shown when recurring occurrences exist in current tab) */}
      {activeRecurringCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setEntryFilter('all')}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                entryFilter === 'all'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({activeItems.length})
            </button>
            <button
              type="button"
              onClick={() => setEntryFilter('one-off')}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                entryFilter === 'one-off'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              One-off ({activeOneOffCount})
            </button>
            <button
              type="button"
              onClick={() => setEntryFilter('recurring')}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1 ${
                entryFilter === 'recurring'
                  ? 'bg-white text-indigo-700 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Repeat size={11} />
              <span>Recurring ({activeRecurringCount})</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-500">
            Edit recurring schedules in Regular Payments below
          </span>
        </div>
      )}

      {/* Line Items List */}
      <div className="space-y-2.5">
        {displayedItems.length > 0 ? (
          displayedItems.map((item, idx) => {
            const isRecurring = Boolean(item.recurringPaymentId);
            return (
            <div
              key={item.id || idx}
              className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-3 space-y-2 transition-colors"
            >
              {isRecurring && (
                <div className="flex items-center justify-between text-[11px] text-indigo-700 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <Repeat size={11} className="shrink-0" />
                    <span>
                      Recurring · {getRecurringFrequencyLabel(item.recurringFrequency)}
                    </span>
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">
                    Synced from Regular Payments · Paid status &amp; link preserved
                  </span>
                </div>
              )}
              {/* Row 1: Category, Description, Remove */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <div className="sm:col-span-4">
                  <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                    Category
                  </label>
                  <input
                    list={datalistId}
                    type="text"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-bold outline-none focus:border-indigo-500"
                    value={item.category || ''}
                    onChange={e =>
                      handleUpdateItem(activeFlow, item.id, { category: e.target.value })
                    }
                    placeholder={
                      activeTab === 'income'
                        ? 'e.g. Sales, Grant, Progress Payment'
                        : 'e.g. Deposit, Settlement, Build Cost'
                    }
                  />
                </div>
                <div className="sm:col-span-7">
                  <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                    Description / Notes
                  </label>
                  <input
                    type="text"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-medium outline-none focus:border-indigo-500"
                    value={item.description || ''}
                    onChange={e =>
                      handleUpdateItem(activeFlow, item.id, { description: e.target.value })
                    }
                    placeholder={
                      activeTab === 'income'
                        ? 'e.g. Lot 1 Settlement / Exit Sale'
                        : 'e.g. Initial 5% Deposit, Builder Progress Claim 1'
                    }
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-4">
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(activeFlow, item.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    title="Remove entry"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Row 2: Date, Amount ($), GST, Status, Link */}
              <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center pt-2 border-t border-slate-100">
                <div className="col-span-1 sm:col-span-3">
                  <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                    Est. Date
                  </label>
                  <input
                    type="date"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-800 font-semibold tabular-nums outline-none focus:border-indigo-500"
                    value={item.date || ''}
                    onChange={e =>
                      handleUpdateItem(activeFlow, item.id, { date: e.target.value })
                    }
                  />
                </div>

                <div className="col-span-1 sm:col-span-3">
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="text-[9px] font-bold text-slate-400 uppercase">
                      Amount ($)
                    </label>
                    {Number(item.amount) > 0 && (
                      <span
                        className={`text-[10px] font-bold tabular-nums ${
                          activeTab === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCompactK(Number(item.amount))}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    className={`w-full bg-white border rounded-lg px-2 py-1 text-xs font-bold tabular-nums outline-none focus:border-indigo-500 ${
                      activeTab === 'income'
                        ? 'border-emerald-200 text-emerald-900'
                        : 'border-rose-200 text-rose-900'
                    }`}
                    value={item.amount === 0 ? '' : item.amount}
                    onChange={e =>
                      handleUpdateItem(activeFlow, item.id, {
                        amount: parseFloat(e.target.value) || 0
                      })
                    }
                    placeholder="0"
                  />
                </div>

                <div className="col-span-1 sm:col-span-1">
                  <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                    GST
                  </label>
                  <select
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-1 py-1 text-xs text-slate-800 font-bold outline-none focus:border-indigo-500 cursor-pointer"
                    value={item.gstType || 'INC'}
                    onChange={e =>
                      handleUpdateItem(activeFlow, item.id, {
                        gstType: e.target.value as 'INC' | 'EX'
                      })
                    }
                  >
                    <option value="INC">INC</option>
                    <option value="EX">EX</option>
                  </select>
                </div>

                <div className="col-span-1 sm:col-span-2">
                  <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                    Status
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateItem(activeFlow, item.id, {
                        status: item.status === 'paid' ? 'projected' : 'paid'
                      })
                    }
                    className={`w-full px-2 py-1 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border transition-colors whitespace-nowrap cursor-pointer ${
                      item.status === 'paid'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                    }`}
                    title="Click to toggle between Projected and Paid"
                  >
                    {item.status === 'paid' ? (
                      <>
                        <Check size={12} />
                        <span>Paid</span>
                      </>
                    ) : (
                      <>
                        <Clock size={12} />
                        <span>Projected</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-[9px] font-bold text-slate-400 uppercase mb-0.5">
                    Link (Doc/URL)
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-indigo-500"
                      value={item.link || ''}
                      onChange={e =>
                        handleUpdateItem(activeFlow, item.id, { link: e.target.value })
                      }
                      placeholder="https://..."
                    />
                    {item.link && (
                      <a
                        href={item.link.startsWith('http') ? item.link : `https://${item.link}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded shrink-0"
                        title="Open link"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
            );
          })
        ) : (
          <div className="p-5 bg-white border border-dashed border-slate-300 rounded-xl text-center space-y-2">
            <p className="text-xs text-slate-500">
              {activeItems.length > 0 && entryFilter !== 'all'
                ? `No ${entryFilter === 'one-off' ? 'one-off' : 'recurring'} ${activeTab} entries match this filter.`
                : activeTab === 'income'
                ? 'No income entries yet. Add an anticipated Sale Price or progressive receipt using the presets above.'
                : 'No expense entries yet. Use the Quick Add presets above for Deposits, Settlement, Soft/Holding/Build Costs, or add a custom expense.'}
            </p>
            {activeItems.length > 0 && entryFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setEntryFilter('all')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                <span>Show All Entries</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleAddItem(activeFlow)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus size={13} />
                <span>{activeTab === 'income' ? 'Add First Income Entry' : 'Add First Expense Entry'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
