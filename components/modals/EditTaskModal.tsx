import React, { useState } from 'react';
import { Mail, Phone, X, Trash2, ExternalLink, Calendar, Clock, AlertTriangle, Loader2, Check, Plus, GripVertical, MessageSquare, Send, User } from 'lucide-react';
import { Subtask, AppSettings } from '../../types';
import { sendTaskEmail } from '../../lib/emailUtils';
import { ScreenRecorder } from '../ScreenRecorder';

const TaskEmailButton: React.FC<{
  task: Subtask,
  settings: AppSettings,
  projectName: string,
  milestoneName: string,
  formatDate: (d: Date | number | undefined) => string
}> = ({ task, settings, projectName, milestoneName, formatDate }) => {
  const [isSending, setIsSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState(false);

  if (!task.assignedTo || !settings.teamMemberDetails?.[task.assignedTo]?.email) return null;

  const handleSendEmail = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSending || sendSuccess) return;
    
    setIsSending(true);
    try {
      await sendTaskEmail(
        settings.teamMemberDetails![task.assignedTo].email!,
        {
          name: task.name,
          displayId: task.displayId,
          description: task.description,
          notes: task.notes,
          status: task.status,
          dueDate: task.dueDate ? formatDate(task.dueDate) : undefined
        },
        projectName,
        milestoneName
      );
      setSendSuccess(true);
      setTimeout(() => setSendSuccess(false), 3000);
    } catch (err) {
      console.error("Failed to send email", err);
      // fallback error
    } finally {
      setIsSending(false);
    }
  };

  return (
    <button 
      type="button"
      onClick={handleSendEmail}
      disabled={isSending || sendSuccess}
      className={`flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border transition-colors ${sendSuccess ? 'text-green-600 bg-green-50 border-green-100' : isSending ? 'text-slate-400 bg-slate-50 border-slate-100' : 'text-blue-600 bg-blue-50 border-blue-100 hover:text-blue-700'}`}
      title="Send Task via Email"
    >
      {isSending ? (
        <Loader2 size={10} className="animate-spin" />
      ) : sendSuccess ? (
        <Check size={10} />
      ) : (
        <Mail size={10} />
      )}
      <span>{sendSuccess ? 'Sent Email' : 'Send Email'}</span>
    </button>
  );
};

interface EditTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: Subtask;
  milestoneName: string;
  projectName: string;
  settings: AppSettings;
  currentUser?: any;
  onUpdate: (updates: Partial<Subtask>) => void;
  onAddComment?: (text: string, author?: string) => void;
  onDelete: () => void;
  topContent?: React.ReactNode;
  children?: React.ReactNode;
  projectTimeUnit?: string;
  onCreateFollowUp?: () => void;
}

export const EditTaskModal: React.FC<EditTaskModalProps> = ({ 
  isOpen, onClose, task, milestoneName, projectName, settings, currentUser, onUpdate, onAddComment, onDelete, topContent, children, projectTimeUnit, onCreateFollowUp
}) => {
  const [showApproveOptions, setShowApproveOptions] = useState(false);
  const [showDisapproveOptions, setShowDisapproveOptions] = useState(false);
  const [disapproveComment, setDisapproveComment] = useState('');
  const [holdResponseInput, setHoldResponseInput] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [commentAuthor, setCommentAuthor] = useState<string>(() => {
    return currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : '') || (settings.people && settings.people[0]) || 'Me';
  });
  const [draggedChecklistIdx, setDraggedChecklistIdx] = useState<number | null>(null);
  const [dragOverChecklistIdx, setDragOverChecklistIdx] = useState<number | null>(null);

  const handlePostComment = () => {
    if (!newCommentText.trim()) return;
    const author = commentAuthor.trim() || currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : '') || 'Me';
    if (onAddComment) {
      onAddComment(newCommentText.trim(), author);
    } else {
      const newComment = {
        text: newCommentText.trim(),
        status: task.status,
        timestamp: Date.now(),
        author: author
      };
      onUpdate({
        commentHistory: [...(task.commentHistory || []), newComment]
      });
    }
    setNewCommentText('');
  };

  const handleCommentKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handlePostComment();
    }
  };

  if (!isOpen || !task) return null;

  // Helper to format timestamp to YYYY-MM-DD for input[type="date"]
  const dateToInput = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  };

  const formatDate = (date: Date | number | undefined) => {
    if (!date) return 'N/A';
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return 'N/A';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = String(d.getFullYear()).slice(-2);
    return settings.dateFormat === 'DD/MM/YY' ? `${day}/${month}/${year}` : `${month}/${day}/${year}`;
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg p-8 border border-slate-200 animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90vh]">
        <div className="flex justify-between items-start border-b border-slate-100 pb-4 mb-4 shrink-0">
            <div>
              <div className="flex items-center gap-2">
                {task.displayId && (
                  <span className="bg-slate-100 text-slate-500 text-[10px] font-black px-2 py-0.5 rounded border border-slate-200 tracking-tighter">
                    {task.displayId}
                  </span>
                )}
                <h3 className="text-xl font-black text-slate-900">Edit Task</h3>
                {task.isImportant && (
                  <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border border-amber-200">
                    <AlertTriangle size={10} className="fill-amber-500 text-amber-600" /> IMPORTANT
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium truncate" title={`Project: ${projectName} | Milestone: ${milestoneName} | Task: ${task.name}`}>Project: <span className="text-indigo-600">{projectName}</span> | Milestone: <span className="text-indigo-600">{milestoneName}</span> | Task: <span className="text-indigo-600">{task.name}</span></p>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors"><X size={20} /></button>
        </div>
        
        <div className="space-y-4 overflow-y-auto flex-1 pr-2">
          {topContent}

          {/* Name & Priority Toggle */}
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Task Name</label>
              <input 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                value={task.name || ''}
                onChange={(e) => onUpdate({ name: e.target.value })}
              />
            </div>
            <button 
              onClick={() => onUpdate({ isImportant: !task.isImportant })}
              className={`h-[46px] w-[46px] flex items-center justify-center rounded-xl border-2 transition-all ${task.isImportant ? 'bg-amber-50 border-amber-400 text-amber-600' : 'bg-slate-50 border-slate-200 text-slate-300 hover:border-slate-300 hover:text-slate-400'}`}
              title="Toggle Importance"
            >
              <AlertTriangle size={20} className={task.isImportant ? "fill-amber-500" : ""} />
            </button>
          </div>
          
          {/* Main Attributes */}
          <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex justify-between">
                  <span>Assigned To (Responsible)</span>
                </label>
                <select 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                  value={task.assignedTo || ''}
                  onChange={(e) => onUpdate({ assignedTo: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {(settings.people || []).map(person => <option key={person} value={person}>{person}</option>)}
                </select>
                {task.assignedTo && settings.teamMemberDetails?.[task.assignedTo] && (
                  <div className="mt-2 flex flex-wrap gap-3 animate-in fade-in slide-in-from-top-1 duration-200">
                    {settings.teamMemberDetails[task.assignedTo].email && (
                      <div className="flex items-center gap-2 mt-2">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                          <Mail size={10} className="text-indigo-500" />
                          {settings.teamMemberDetails[task.assignedTo].email}
                        </div>
                        <TaskEmailButton 
                          task={task} 
                          settings={settings} 
                          projectName={projectName} 
                          milestoneName={milestoneName} 
                          formatDate={formatDate}
                        />
                      </div>
                    )}
                    {settings.teamMemberDetails[task.assignedTo].phone && (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                        <Phone size={10} className="text-emerald-500" />
                        {settings.teamMemberDetails[task.assignedTo].phone}
                      </div>
                    )}
                  </div>
                )}
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Role (Planning)</label>
              <select 
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                value={task.role || ''}
                onChange={(e) => onUpdate({ role: e.target.value })}
              >
                <option value="">No Role Assigned</option>
                {(settings.roles || []).map(role => <option key={role} value={role}>{role}</option>)}
              </select>
              <div className="mt-2">
                <p className="text-[10px] text-slate-400 leading-tight italic">Roles are for structure. Names represent actual personnel assignments.</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Accountable</label>
                <select 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-medium outline-none focus:ring-2 focus:ring-indigo-500 mb-4"
                  value={task.accountable || ''}
                  onChange={(e) => onUpdate({ accountable: e.target.value || undefined, approvalStatus: e.target.value ? task.approvalStatus || 'pending' : undefined })}
                >
                  <option value="">None</option>
                  {(settings.people || []).map(person => <option key={person} value={person}>{person}</option>)}
                </select>
              </div>
              <div>
                 <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Consulted</label>
                 <select 
                   className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-medium outline-none focus:ring-2 focus:ring-indigo-500 h-24"
                   multiple
                   value={task.consulted || []}
                   onChange={(e) => {
                     const vals = Array.from(e.target.selectedOptions).map(opt => (opt as HTMLOptionElement).value);
                     onUpdate({ consulted: vals.length > 0 ? vals : undefined });
                   }}
                 >
                   {(settings.people || []).map(person => <option key={person} value={person}>{person}</option>)}
                 </select>
              </div>
              <div>
                 <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Informed</label>
                 <select 
                   className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-medium outline-none focus:ring-2 focus:ring-indigo-500 h-24"
                   multiple
                   value={task.informed || []}
                   onChange={(e) => {
                     const vals = Array.from(e.target.selectedOptions).map(opt => (opt as HTMLOptionElement).value);
                     onUpdate({ informed: vals.length > 0 ? vals : undefined });
                   }}
                 >
                   {(settings.people || []).map(person => <option key={person} value={person}>{person}</option>)}
                 </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex justify-between">
                <span>Status</span>
                {task.accountable && task.status === 'Complete' && task.approvalStatus === 'pending' && <span className="text-amber-500">Pending Approval</span>}
                {task.accountable && task.status === 'Complete' && task.approvalStatus === 'approved' && <span className="text-emerald-500 flex items-center gap-1"><Check size={10} /> Approved</span>}
              </label>
              <div className="flex gap-2">
                <select 
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                  value={task.status || ''}
                  onChange={(e) => onUpdate({ status: e.target.value })}
                >
                  {(settings.statuses || []).map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                {task.accountable && task.status === 'Complete' && task.approvalStatus !== 'approved' && (
                  <div className="flex gap-2">
                    <button 
                      onClick={() => { setShowApproveOptions(true); setShowDisapproveOptions(false); }}
                      className="bg-emerald-600 text-white font-bold px-4 rounded-xl hover:bg-emerald-700 transition"
                    >
                      Approve
                    </button>
                    <button 
                      onClick={() => { setShowDisapproveOptions(true); setShowApproveOptions(false); }}
                      className="bg-rose-600 text-white font-bold px-4 rounded-xl hover:bg-rose-700 transition"
                    >
                      Disapprove
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Approval / Disapproval Flow Overlays */}
            {showApproveOptions && (
              <div className="mt-2 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                <p className="text-sm font-bold text-emerald-800 mb-2">How would you like to approve this?</p>
                <div className="flex gap-2">
                  <button 
                    onClick={() => {
                      onUpdate({ approvalStatus: 'approved' });
                      setShowApproveOptions(false);
                    }}
                    className="flex-1 bg-white text-emerald-700 font-bold py-2 rounded-lg border border-emerald-200 hover:bg-emerald-100 transition"
                  >
                    Set as Complete
                  </button>
                  <button 
                    onClick={() => {
                      onUpdate({ approvalStatus: 'approved' });
                      if (onCreateFollowUp) onCreateFollowUp();
                      setShowApproveOptions(false);
                    }}
                    className="flex-1 bg-emerald-600 text-white font-bold py-2 rounded-lg hover:bg-emerald-700 transition"
                  >
                    Create Follow Up
                  </button>
                </div>
              </div>
            )}

            {showDisapproveOptions && (
              <div className="mt-2 p-4 bg-rose-50 border border-rose-200 rounded-xl">
                <p className="text-sm font-bold text-rose-800 mb-2">Add a comment explaining what needs to be fixed:</p>
                <textarea 
                  className="w-full h-20 bg-white border border-rose-200 rounded-lg px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-rose-500 resize-none mb-2"
                  placeholder="Needs more work on..."
                  value={disapproveComment}
                  onChange={(e) => setDisapproveComment(e.target.value)}
                />
                <div className="flex gap-2 justify-end">
                  <button 
                    onClick={() => setShowDisapproveOptions(false)}
                    className="px-4 py-2 text-sm font-bold text-slate-500 hover:text-slate-700"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={() => {
                      const approverName = commentAuthor || currentUser?.displayName || currentUser?.email || 'Approver';
                      const commentMsg = `Approver Note: ${disapproveComment.trim()}`;
                      if (onAddComment) {
                        onAddComment(commentMsg, approverName);
                      }
                      onUpdate({ 
                        approvalStatus: 'rejected', 
                        status: 'Started', 
                        notes: task.notes ? `${task.notes}\n\n${commentMsg}` : commentMsg 
                      });
                      setShowDisapproveOptions(false);
                      setDisapproveComment('');
                    }}
                    disabled={!disapproveComment.trim()}
                    className="bg-rose-600 text-white font-bold px-4 py-2 rounded-lg hover:bg-rose-700 transition disabled:opacity-50"
                  >
                    Send Back to Started
                  </button>
                </div>
              </div>
            )}

            {task.status === 'Held' && (
              <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <h4 className="text-sm font-bold text-amber-900 mb-2">Hold Details</h4>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-black text-amber-700 uppercase tracking-widest mb-1">Make someone responsible for the hold</label>
                    <select 
                      className="w-full bg-white border border-amber-200 rounded-lg px-4 py-2 text-slate-900 outline-none focus:ring-2 focus:ring-amber-500"
                      value={task.holdOwner || ''}
                      onChange={(e) => onUpdate({ holdOwner: e.target.value })}
                    >
                      <option value="">Select someone...</option>
                      {(settings.people || []).map(person => <option key={person} value={person}>{person}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-amber-700 uppercase tracking-widest mb-1">Question / Reason for hold</label>
                    <textarea
                      className="w-full bg-white border border-amber-200 rounded-lg px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-amber-500 resize-none h-16"
                      value={task.holdQuestion || ''}
                      onChange={(e) => onUpdate({ holdQuestion: e.target.value })}
                      placeholder="Why is it held? What do you need?"
                    />
                  </div>
                  <div className="bg-white border border-amber-200 rounded-lg p-3">
                    <label className="block text-[10px] font-black text-amber-700 uppercase tracking-widest mb-1">Respond & Unhold</label>
                    <textarea 
                      className="w-full bg-white border border-amber-200 rounded-lg px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-amber-500 resize-none h-16 mb-2"
                      placeholder="Answer the question..."
                      value={holdResponseInput}
                      onChange={(e) => setHoldResponseInput(e.target.value)}
                    />
                    <div className="flex justify-end">
                      <button
                         onClick={() => {
                           const responderName = task.holdOwner || commentAuthor || currentUser?.displayName || currentUser?.email || 'Team Member';
                           const holdMsg = `Hold Resolved (${responderName}): ${holdResponseInput.trim()}${task.holdQuestion ? ` [Question was: "${task.holdQuestion}"]` : ''}`;
                           if (onAddComment) {
                             onAddComment(holdMsg, responderName);
                           }
                           onUpdate({ 
                             status: 'Started', 
                             holdOwner: undefined,
                             holdQuestion: undefined,
                             notes: task.notes ? `${task.notes}\n\n${holdMsg}` : holdMsg 
                           });
                           setHoldResponseInput('');
                         }}
                         disabled={!holdResponseInput.trim()}
                         className="px-4 py-2 bg-amber-600 text-white rounded-lg font-bold text-sm hover:bg-amber-700 transition disabled:opacity-50"
                      >
                        Submit Response & Start Task
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            <div className="flex items-center gap-6 mt-1">
               <label className="flex items-center gap-2 cursor-pointer">
                 <input 
                   type="checkbox" 
                   className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                   checked={!!task.isImportant}
                   onChange={(e) => onUpdate({ isImportant: e.target.checked })}
                 />
                 <span className="text-sm font-bold text-slate-700 flex items-center gap-1.5">
                   <AlertTriangle size={14} className={task.isImportant ? "text-amber-500 fill-amber-100" : "text-slate-400"} /> Important
                 </span>
               </label>

               <label className="flex items-center gap-2 cursor-pointer">
                 <input 
                   type="checkbox" 
                   className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                   checked={!!task.isToday}
                   onChange={(e) => onUpdate({ isToday: e.target.checked })}
                 />
                 <span className="text-sm font-bold text-slate-700 flex items-center gap-1.5">
                   <Calendar size={14} className={task.isToday ? "text-indigo-600" : "text-slate-400"} /> Today
                 </span>
               </label>
            </div>
          </div>

          {/* Timing & Scheduling */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
             <div className="flex items-center gap-2 mb-3 text-indigo-600 font-bold text-xs uppercase tracking-wider">
               <Clock size={14} /> Schedule & Effort
             </div>
             <div className="grid grid-cols-3 gap-4">
                <div>
                   <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Due Date</label>
                   <div className="relative">
                      <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input 
                        type="date"
                        className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 font-bold outline-none focus:border-indigo-500"
                        value={dateToInput(task.dueDate)}
                        onChange={(e) => onUpdate({ dueDate: e.target.valueAsNumber || undefined })}
                      />
                   </div>
                </div>
                <div>
                   <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Est. Effort</label>
                   <div className="flex gap-2">
                     <input 
                       type="number"
                       className="w-16 bg-white border border-slate-200 rounded-xl px-2 py-2 text-sm text-center text-slate-900 font-bold outline-none focus:border-indigo-500"
                       placeholder="0"
                       value={task.estimatedTime || ''}
                       onChange={(e) => onUpdate({ estimatedTime: parseFloat(e.target.value) || undefined })}
                     />
                     <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-sm text-slate-500 font-bold flex items-center justify-center shadow-sm">
                       <span className="uppercase text-[10px]">{projectTimeUnit || 'days'}</span>
                     </div>
                   </div>
                </div>
                <div>
                   <label className="block text-[10px] font-bold text-emerald-600 uppercase mb-1">Actual Effort</label>
                   <div className="flex gap-2">
                     <input 
                       type="number"
                       className="w-16 bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-2 text-sm text-center text-emerald-900 font-bold outline-none focus:border-emerald-500"
                       placeholder="0"
                       value={task.actualTime || ''}
                       onChange={(e) => onUpdate({ actualTime: parseFloat(e.target.value) || undefined })}
                     />
                     <div className="flex-1 bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-2 text-sm text-emerald-600 font-bold flex items-center justify-center shadow-sm">
                       <span className="uppercase text-[10px]">{projectTimeUnit || 'days'}</span>
                     </div>
                   </div>
                </div>
             </div>
          </div>

          {/* Links & Description */}
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Resource Link (URL)</label>
            <div className="flex gap-2">
              <input 
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="https://drive.google.com/..."
                value={task.link || ''}
                onChange={(e) => onUpdate({ link: e.target.value })}
              />
              {task.link && (
                <a 
                  href={task.link.startsWith('http') ? task.link : `https://${task.link}`} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-100 transition-colors"
                >
                  <ExternalLink size={20} />
                </a>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center justify-between">
              <span>Checklist Items</span>
              {(task.checklist || []).length > 1 && (
                <span className="text-[9px] font-semibold text-slate-400 lowercase tracking-normal">drag to rearrange</span>
              )}
            </label>
            <div className="space-y-1.5 mb-3">
              {(task.checklist || []).map((item, idx) => (
                <div 
                  key={item.id} 
                  draggable={true}
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData('text/plain', String(idx));
                    e.dataTransfer.effectAllowed = 'move';
                    setDraggedChecklistIdx(idx);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverChecklistIdx !== idx) {
                      setDragOverChecklistIdx(idx);
                    }
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    if (dragOverChecklistIdx === idx) {
                      setDragOverChecklistIdx(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (draggedChecklistIdx !== null && draggedChecklistIdx !== idx) {
                      const newChecklist = [...(task.checklist || [])];
                      const [moved] = newChecklist.splice(draggedChecklistIdx, 1);
                      newChecklist.splice(idx, 0, moved);
                      onUpdate({ checklist: newChecklist });
                    }
                    setDraggedChecklistIdx(null);
                    setDragOverChecklistIdx(null);
                  }}
                  onDragEnd={() => {
                    setDraggedChecklistIdx(null);
                    setDragOverChecklistIdx(null);
                  }}
                  className={`flex items-center gap-2 p-1.5 rounded-lg border border-transparent transition-all group/chk ${
                    draggedChecklistIdx === idx ? 'opacity-40 scale-[0.98] bg-slate-100 ring-2 ring-indigo-200' : 'hover:bg-slate-50'
                  } ${
                    dragOverChecklistIdx === idx && draggedChecklistIdx !== idx ? 'border-indigo-400 bg-indigo-50/70 shadow-xs' : ''
                  }`}
                >
                  <div 
                    className="text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing p-0.5 rounded transition-colors shrink-0 group-hover/chk:text-slate-500" 
                    title="Drag to rearrange"
                  >
                    <GripVertical size={13} />
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      const newChecklist = [...(task.checklist || [])];
                      newChecklist[idx] = { ...item, completed: !item.completed };
                      onUpdate({ checklist: newChecklist });
                    }}
                    className={`flex-shrink-0 w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                      item.completed ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white hover:border-indigo-400'
                    }`}
                  >
                    {item.completed && <Check size={14} />}
                  </button>
                  <input
                    type="text"
                    className={`flex-1 bg-transparent border-none text-sm outline-none focus:ring-0 ${item.completed ? 'text-slate-400 line-through' : 'text-slate-700'}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const newItem = { id: `chk-${Date.now()}`, text: '', completed: false };
                        onUpdate({ checklist: [...(task.checklist || []), newItem] });
                      }
                    }}
                    autoFocus={item.text === ''}
                    value={item.text}
                    onChange={(e) => {
                      const newChecklist = [...(task.checklist || [])];
                      newChecklist[idx] = { ...item, text: e.target.value };
                      onUpdate({ checklist: newChecklist });
                    }}
                  />
                  <button 
                    type="button"
                    onClick={() => {
                      const newChecklist = (task.checklist || []).filter(c => c.id !== item.id);
                      onUpdate({ checklist: newChecklist });
                    }}
                    className="p-1 text-slate-400 hover:text-rose-500 rounded transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-2 mt-2">
                <button 
                  type="button"
                  onClick={() => {
                    const newItem = { id: `chk-${Date.now()}`, text: '', completed: false };
                    onUpdate({ checklist: [...(task.checklist || []), newItem] });
                  }}
                  className="flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition bg-indigo-50 px-2 py-1.5 rounded-lg"
                >
                  <Plus size={14} /> Add Item
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Description</label>
            <textarea 
              className="w-full h-24 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              value={task.description || ''}
              onChange={(e) => onUpdate({ description: e.target.value })}
            />
          </div>

          {/* Comments & Activity Section */}
          <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-black text-indigo-700 uppercase tracking-widest flex items-center gap-1.5">
                <MessageSquare size={13} className="text-indigo-600" />
                Comments & Activity ({task.commentHistory?.length || 0})
              </label>
              <span className="text-[10px] text-slate-400 font-semibold">
                Feeds into Activity Feed
              </span>
            </div>

            {/* Comment History List */}
            {task.commentHistory && task.commentHistory.length > 0 ? (
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {task.commentHistory.map((ch, idx) => (
                  <div key={idx} className="bg-white rounded-xl p-3 border border-slate-200/80 shadow-xs">
                    <div className="flex items-center justify-between mb-1.5 gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-black shrink-0">
                          {(ch.author || 'U').charAt(0).toUpperCase()}
                        </div>
                        <span className="text-xs font-bold text-slate-800 truncate">
                          {ch.author || 'Team Member'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[9px] font-bold text-indigo-600 uppercase px-2 py-0.5 bg-indigo-50 border border-indigo-100 rounded-full">
                          {ch.status}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {new Date(ch.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} {new Date(ch.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed pl-6">
                      {ch.text}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-400 italic bg-white p-3 rounded-xl border border-dashed border-slate-200 text-center">
                No comments yet. Post the first update or comment below.
              </div>
            )}

            {/* New Comment Input Box */}
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100 transition-all">
              <textarea
                className="w-full bg-transparent text-sm text-slate-900 outline-none resize-none placeholder:text-slate-400 min-h-[56px]"
                placeholder="Write a comment or update (Ctrl+Enter to post)..."
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                onKeyDown={handleCommentKeyDown}
              />
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 mt-1 gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <User size={12} className="text-slate-400" />
                  <span className="text-[10px] font-bold uppercase text-slate-400">As:</span>
                  <select
                    value={commentAuthor}
                    onChange={(e) => setCommentAuthor(e.target.value)}
                    className="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 outline-none cursor-pointer hover:border-indigo-300"
                  >
                    {currentUser?.displayName && (
                      <option value={currentUser.displayName}>{currentUser.displayName} (You)</option>
                    )}
                    {currentUser?.email && !currentUser?.displayName && (
                      <option value={currentUser.email.split('@')[0]}>{currentUser.email.split('@')[0]} (You)</option>
                    )}
                    {(settings.people || []).map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handlePostComment}
                  disabled={!newCommentText.trim()}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg transition-all shadow-xs cursor-pointer"
                >
                  <Send size={12} />
                  <span>Post Comment</span>
                </button>
              </div>
            </div>
          </div>

          {/* Scratchpad Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Internal Scratchpad Notes
              </label>
              {task.notes && task.notes.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    if (task.notes?.trim()) {
                      const author = commentAuthor || currentUser?.displayName || currentUser?.email || 'Me';
                      if (onAddComment) {
                        onAddComment(task.notes.trim(), author);
                      }
                      onUpdate({ notes: '' });
                    }
                  }}
                  className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded transition-colors"
                  title="Move this scratchpad note into the formal comments and activity feed"
                >
                  Post Note as Comment &rarr;
                </button>
              )}
            </div>
            <textarea 
              className="w-full h-20 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              placeholder="Private draft notes..."
              value={task.notes || ''}
              onChange={(e) => onUpdate({ notes: e.target.value })}
            />
          </div>
          
          <ScreenRecorder 
            taskId={task.id}
            existingUrl={task.recordingUrl}
            onUploadSuccess={(url, type) => onUpdate({ recordingUrl: url, recordingType: type })}
            onRemove={() => onUpdate({ recordingUrl: undefined, recordingType: undefined })}
          />

          {children}
        </div>

        <div className="flex justify-between items-center pt-4 border-t border-slate-100 mt-4 shrink-0">
          <button 
            onClick={onDelete}
            className="text-red-500 hover:text-red-700 text-xs font-bold px-3 py-2 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-2"
          >
            <Trash2 size={14} /> Delete Task
          </button>
          <button 
            onClick={onClose}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-8 py-2.5 rounded-xl shadow-lg shadow-indigo-200 transition-all active:scale-95"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
