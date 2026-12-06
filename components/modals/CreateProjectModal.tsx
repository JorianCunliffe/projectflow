import React, { useState } from 'react';
import { Wand2, Copy, X } from 'lucide-react';
import { AppSettings, Project, CashFlowItem, RecurringPayment } from '../../types';
import {
  migrateLegacyFinancialsToCashFlow,
  syncRecurringPaymentsToCashFlow
} from '../../services/cashFlowExcelService';
import { UnifiedCashFlowEditor } from './UnifiedCashFlowEditor';
import { RegularPaymentsEditor } from './RegularPaymentsEditor';

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  isGenerating: boolean;
  onCreate: (projectData: any, useAI: boolean) => void;
  archivedProjects: Project[];
  activeProjects: Project[];
  onReinstate: (projectId: string) => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({ 
  isOpen, onClose, settings, isGenerating, onCreate, archivedProjects, activeProjects, onReinstate 
}) => {
  const [newProject, setNewProject] = useState({ 
    name: '', 
    company: '', 
    type: '', 
    folder: '',
    cloneFromId: '',
    startDate: new Date().toISOString().split('T')[0],
    timeUnit: 'days',
    timeBuffer: 0,
    cashRequirement: 0,
    debtRequirement: 0,
    valueAtCompletion: 0,
    profit: 0,
    builderName: '',
    incomes: [] as CashFlowItem[],
    expenses: [] as CashFlowItem[],
    recurringPayments: [] as RecurringPayment[]
  });

  const handleRecurringPaymentsChange = (nextSchedules: RecurringPayment[]) => {
    setNewProject(prev => {
      const synced = syncRecurringPaymentsToCashFlow(
        nextSchedules,
        prev.incomes || [],
        prev.expenses || []
      );
      return {
        ...prev,
        recurringPayments: nextSchedules,
        incomes: synced.incomes,
        expenses: synced.expenses
      };
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col relative border border-slate-200 animate-in fade-in zoom-in duration-200">
        {isGenerating && (
          <div className="absolute inset-0 bg-white/90 z-30 flex flex-col items-center justify-center p-8 text-center animate-in zoom-in duration-300 rounded-3xl">
            <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mb-6 border border-indigo-100 relative">
              <Wand2 className="w-10 h-10 text-indigo-600 animate-bounce" />
              <div className="absolute inset-0 rounded-3xl ring-4 ring-indigo-500/20 animate-ping" />
            </div>
            <p className="text-slate-900 font-black text-xl mb-2">Gemini is Strategizing...</p>
            <p className="text-slate-500 text-sm font-medium">Constructing a dependency map and detailed subtask hierarchy for your project.</p>
          </div>
        )}

        {/* Header */}
        <div className="flex justify-between items-center px-8 pt-6 pb-4 border-b border-slate-100 shrink-0">
          <h3 className="text-2xl font-black text-slate-900">Start New Project</h3>
          <button 
            onClick={onClose} 
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Form Content */}
        <div className="p-8 overflow-y-auto flex-1 space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div className="col-span-2">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Project Identity</label>
              <input 
                type="text" 
                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 text-slate-900 font-bold placeholder-slate-300 transition-all"
                value={newProject.name}
                onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
                placeholder="e.g. Skyline Towers Phase 1"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Company</label>
              <select className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-slate-900 font-bold shadow-sm transition-all" value={newProject.company} onChange={(e) => setNewProject({ ...newProject, company: e.target.value })}>
                <option value="">Select...</option>
                {(settings.companies || []).map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Category</label>
              <select className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-slate-900 font-bold shadow-sm transition-all" value={newProject.type} onChange={(e) => setNewProject({ ...newProject, type: e.target.value })}>
                <option value="">Select...</option>
                {(settings.projectTypes || []).map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Folder / Workspace</label>
              <select className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-slate-900 font-bold shadow-sm transition-all" value={newProject.folder} onChange={(e) => setNewProject({ ...newProject, folder: e.target.value })}>
                <option value="">None (Ungrouped)</option>
                {(settings.folders || ['Residential', 'Commercial', 'Civil & Land', 'Completed']).map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-black text-indigo-400 uppercase tracking-widest mb-2 flex items-center gap-1"><Copy size={12}/> Clone From Existing Project (Optional)</label>
              <select 
                className="w-full bg-indigo-50/50 border-2 border-indigo-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-indigo-900 font-bold shadow-sm transition-all" 
                value={newProject.cloneFromId} 
                onChange={(e) => {
                  const cId = e.target.value;
                  if (!cId) {
                    setNewProject(prev => ({ ...prev, cloneFromId: '' }));
                    return;
                  }
                  const source = [...activeProjects, ...archivedProjects].find(p => p.id === cId);
                  if (source) {
                    const { incomes, expenses } = migrateLegacyFinancialsToCashFlow(source);
                    const clonedRecurring: RecurringPayment[] = (source.recurringPayments || []).map(rec => ({
                      ...rec,
                      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
                    }));
                    const manualIncomes = incomes
                      .filter(inc => !inc.recurringPaymentId)
                      .map(inc => ({
                        ...inc,
                        id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        gstType: inc.gstType || 'INC',
                        status: 'projected' as const
                      }));
                    const manualExpenses = expenses
                      .filter(exp => !exp.recurringPaymentId)
                      .map(exp => ({
                        ...exp,
                        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        gstType: exp.gstType || 'INC',
                        status: 'projected' as const
                      }));
                    const syncedCloned = syncRecurringPaymentsToCashFlow(
                      clonedRecurring,
                      manualIncomes,
                      manualExpenses
                    );

                    setNewProject(prev => ({
                      ...prev,
                      cloneFromId: cId,
                      company: source.company || prev.company,
                      type: source.type || prev.type,
                      folder: source.folder || prev.folder,
                      timeUnit: source.timeUnit || prev.timeUnit,
                      timeBuffer: source.timeBuffer || prev.timeBuffer,
                      cashRequirement: source.cashRequirement || 0,
                      debtRequirement: source.debtRequirement || 0,
                      valueAtCompletion: source.valueAtCompletion || 0,
                      profit: source.profit || 0,
                      builderName: source.builderName || prev.builderName,
                      recurringPayments: clonedRecurring,
                      incomes: syncedCloned.incomes,
                      expenses: syncedCloned.expenses
                    }));
                  }
                }}
              >
                <option value="">Do not clone...</option>
                {activeProjects.length > 0 && (
                  <optgroup label="Active Projects">
                    {activeProjects.map(p => <option key={p.id} value={p.id}>{p.displayId} - {p.name}</option>)}
                  </optgroup>
                )}
                {archivedProjects.length > 0 && (
                  <optgroup label="Archived Projects">
                    {archivedProjects.map(p => <option key={p.id} value={p.id}>{p.displayId} - {p.name}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
            <div className="col-span-1">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Start Date</label>
              <input 
                type="date" 
                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-slate-900 font-bold shadow-sm transition-all"
                value={newProject.startDate}
                onChange={(e) => setNewProject({ ...newProject, startDate: e.target.value })}
              />
            </div>
            <div className="col-span-1">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Estimates Time Unit</label>
              <select 
                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-slate-900 font-bold shadow-sm transition-all"
                value={newProject.timeUnit}
                onChange={(e) => setNewProject({ ...newProject, timeUnit: e.target.value })}
              >
                <option value="hours">Hours</option>
                <option value="days">Days</option>
                <option value="weeks">Weeks</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2">Time Buffer ({newProject.timeUnit})</label>
              <input 
                type="number" 
                className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-3 outline-none focus:border-indigo-500 text-slate-900 font-bold shadow-sm transition-all"
                value={newProject.timeBuffer || ''}
                onChange={(e) => setNewProject({ ...newProject, timeBuffer: parseFloat(e.target.value) || 0 })}
                placeholder="0"
              />
            </div>
          </div>

          <UnifiedCashFlowEditor
            idPrefix="create-project"
            incomes={newProject.incomes || []}
            expenses={newProject.expenses || []}
            builderName={newProject.builderName || ''}
            onChangeIncomes={(next) => setNewProject(prev => ({ ...prev, incomes: next }))}
            onChangeExpenses={(next) => setNewProject(prev => ({ ...prev, expenses: next }))}
            onChangeBuilderName={(next) => setNewProject(prev => ({ ...prev, builderName: next }))}
          />

          <RegularPaymentsEditor
            idPrefix="create-project"
            recurringPayments={newProject.recurringPayments || []}
            incomes={newProject.incomes || []}
            expenses={newProject.expenses || []}
            defaultStartDate={newProject.startDate}
            onChangeRecurringPayments={handleRecurringPaymentsChange}
          />

          {archivedProjects.length > 0 && (
            <div className="bg-amber-50 rounded-2xl p-4 border border-amber-100">
              <label className="block text-xs font-black text-amber-600 uppercase tracking-widest mb-2">Reinstate Archived Project</label>
              <select 
                className="w-full bg-white border-2 border-amber-100 rounded-xl px-4 py-2 text-slate-900 font-bold outline-none focus:border-amber-500"
                onChange={(e) => {
                  if (e.target.value) {
                    onReinstate(e.target.value);
                  }
                }}
                defaultValue=""
              >
                <option value="" disabled>Select a project to reinstate...</option>
                {archivedProjects.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Pinned / Sticky Footer */}
        <div className="p-6 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 rounded-b-3xl shrink-0">
          <button 
            onClick={onClose} 
            className="bg-white hover:bg-slate-100 text-slate-700 font-bold px-6 py-3.5 rounded-2xl border border-slate-200 transition-all active:scale-95 shadow-sm cursor-pointer"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2.5">
            {!newProject.cloneFromId ? (
              <>
                <button 
                  onClick={() => onCreate(newProject, false)} 
                  disabled={!newProject.name}
                  className="bg-white border-2 border-indigo-200 hover:border-indigo-600 text-indigo-700 font-bold px-5 py-3.5 rounded-2xl transition-all shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  Create Blank
                </button>
                <button 
                  onClick={() => onCreate(newProject, true)} 
                  disabled={!newProject.name}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-6 py-3.5 rounded-2xl shadow-lg shadow-indigo-200 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Wand2 size={18} /> AI Generate
                </button>
              </>
            ) : (
              <button 
                onClick={() => onCreate(newProject, false)} 
                disabled={!newProject.name}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-6 py-3.5 rounded-2xl shadow-lg shadow-indigo-200 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Copy size={18} /> Clone Project
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};