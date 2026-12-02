import React, { useState } from 'react';
import { Cloud, ShieldAlert, CheckCircle2, LogOut, History, Database, AlertTriangle, ArrowRight, X } from 'lucide-react';
import { firebaseService } from '../../services/firebaseService';

interface CloudSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  cloudStatus: 'disconnected' | 'syncing' | 'connected' | 'error';
  syncError: string | null;
  onDisconnect: () => void;
  onRestoreBackup: () => void;
  onExportBackup?: () => void;
}

export const CloudSetupModal: React.FC<CloudSetupModalProps> = ({ 
  isOpen, onClose, cloudStatus, syncError, onDisconnect, onRestoreBackup, onExportBackup 
}) => {
  const [firebaseConfigInput, setFirebaseConfigInput] = useState('');
  const [configError, setConfigError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSaveFirebaseConfig = () => {
    const success = firebaseService.configure(firebaseConfigInput);
    if (success) {
      onClose();
    } else {
      setConfigError("Invalid configuration format. Please ensure it contains 'databaseURL'.");
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-white/20 flex flex-col max-h-[90vh]">
        <div className="p-8 border-b border-slate-100 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-4">
              <div className={`p-3 rounded-2xl ${cloudStatus === 'error' ? 'bg-red-50 text-red-600' : 'bg-indigo-50 text-indigo-600'}`}>
                {cloudStatus === 'error' ? <ShieldAlert size={28} /> : <Cloud size={28} />}
              </div>
              <div>
                <h3 className="text-2xl font-black text-slate-900">Cloud Sync Setup</h3>
                <p className="text-sm text-slate-500">Connect to Google Firebase for real-time collaboration.</p>
              </div>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors"><X size={24} /></button>
        </div>
        
        <div className="p-8 overflow-y-auto">
          {firebaseService.isConfigured() ? (
            <div className="space-y-6">
              <div className="text-center">
                {cloudStatus === 'error' ? (
                  <div className="w-20 h-20 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 animate-pulse">
                      <ShieldAlert size={40} />
                  </div>
                ) : (
                  <div className="w-20 h-20 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-4">
                      <CheckCircle2 size={40} />
                  </div>
                )}
                
                <h4 className="text-xl font-bold text-slate-800">
                  {cloudStatus === 'error' ? 'Sync Paused - Error' : 'You are connected!'}
                </h4>
                
                {cloudStatus === 'error' && (
                  <div className="text-left bg-red-50/90 border border-red-200 rounded-2xl p-5 mt-4 space-y-4">
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="text-red-600 shrink-0 mt-0.5" size={20} />
                      <div>
                        <h5 className="text-sm font-bold text-red-900">Firebase Permission Denied</h5>
                        <p className="text-xs text-red-700 font-mono mt-1 break-all bg-red-100/60 p-2 rounded-lg border border-red-200">
                          {syncError}
                        </p>
                      </div>
                    </div>

                    <div className="text-xs text-slate-700 space-y-2 pt-2 border-t border-red-100">
                      <p className="font-semibold text-slate-900">Why this happens:</p>
                      <ul className="list-disc pl-5 space-y-1 text-slate-600">
                        <li>Your Firebase Realtime Database 30-day Test Mode rules expired, or</li>
                        <li>The Security Rules for multi-tenant projects haven't been published in your Firebase Console.</li>
                      </ul>
                    </div>

                    {/* Step-by-Step Fix */}
                    <div className="bg-white rounded-xl p-4 border border-red-200/60 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">How to fix in 60 seconds:</span>
                        <a 
                          href="https://console.firebase.google.com" 
                          target="_blank" 
                          rel="noreferrer"
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline inline-flex items-center gap-1"
                        >
                          Open Firebase Console &rarr;
                        </a>
                      </div>
                      <ol className="text-xs text-slate-600 list-decimal pl-5 space-y-1">
                        <li>Go to <strong>Firebase Console &gt; Build &gt; Realtime Database &gt; Rules</strong>.</li>
                        <li>Paste either the <strong>Recommended Rules</strong> or <strong>Team Auth Rules</strong> below into the editor.</li>
                        <li>Click <strong>Publish</strong>, then return here and reload.</li>
                      </ol>

                      {/* Copy Rules Button */}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const rulesJson = JSON.stringify({
                              "rules": {
                                "invites": {
                                  "$token": {
                                    ".read": "auth != null",
                                    ".write": "auth != null"
                                  }
                                },
                                "projects": {
                                  "$orgId": {
                                    ".read": "auth != null",
                                    ".write": "auth != null"
                                  }
                                },
                                "users": {
                                  "$uid": {
                                    ".read": "auth != null",
                                    ".write": "auth != null"
                                  }
                                },
                                "organizations": {
                                  "$orgId": {
                                    ".read": "auth != null",
                                    ".write": "auth != null"
                                  }
                                },
                                "accounts": {
                                  ".read": false,
                                  ".write": false
                                }
                              }
                            }, null, 2);
                            navigator.clipboard.writeText(rulesJson);
                            alert("Team Security Rules copied to clipboard! Paste them in Firebase Console > Realtime Database > Rules tab and click Publish.");
                          }}
                          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg text-xs border border-indigo-200 transition-colors"
                        >
                          Copy Recommended Rules JSON
                        </button>
                        {onExportBackup && (
                          <button
                            type="button"
                            onClick={onExportBackup}
                            className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg text-xs border border-emerald-200 transition-colors"
                          >
                            Export Safety Backup (JSON)
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <p className="text-slate-500 max-w-md mx-auto mt-4 text-xs">
                  Your local workspace is currently active, but changes cannot sync to Firebase until rules allow access.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
                  <button 
                    onClick={() => window.location.reload()}
                    className="bg-indigo-600 text-white font-bold px-5 py-2.5 rounded-xl hover:bg-indigo-700 transition-colors text-xs"
                  >
                    Retry Connection
                  </button>
                  <button 
                    onClick={onDisconnect}
                    className="bg-red-50 text-red-600 font-bold px-5 py-2.5 rounded-xl hover:bg-red-100 transition-colors flex items-center gap-2 text-xs"
                  >
                    <LogOut size={16} /> Disconnect & Switch to Local
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-6 mt-6">
                <h5 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <History size={18} className="text-indigo-600" /> Disaster Recovery
                </h5>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-slate-800">Restore from Safety Backup</p>
                    <p className="text-xs text-slate-500 mt-1">
                      If your data disappeared, use this to revert to the last successful download from the cloud.
                    </p>
                  </div>
                  <button 
                    onClick={onRestoreBackup}
                    className="bg-white border-2 border-indigo-100 hover:border-indigo-600 text-indigo-700 font-bold px-4 py-2 rounded-lg transition-colors whitespace-nowrap active:scale-95 text-xs"
                  >
                    Restore Backup
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200">
                <h4 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Database size={18} className="text-indigo-600" />
                  How to get your credentials:
                </h4>
                <ol className="space-y-3 text-sm text-slate-600 list-decimal pl-5">
                  <li>Go to <a href="https://console.firebase.google.com" target="_blank" className="text-indigo-600 font-bold hover:underline">console.firebase.google.com</a> and create a new project.</li>
                  <li>In the project overview, click the <strong>Web (&lt;/&gt;)</strong> icon to register a web app.</li>
                  <li>Copy the <code>firebaseConfig</code> object shown in the setup step.</li>
                  <li>Make sure to enable <strong>Realtime Database</strong> in the Firebase console sidebar.</li>
                  <li>Start in <strong>Test Mode</strong> for development (or configure rules for read/write).</li>
                </ol>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-400 uppercase tracking-widest">Firebase Configuration</label>
                <textarea 
                  className="w-full h-48 bg-slate-900 text-slate-50 font-mono text-xs p-4 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 resize-none border border-slate-800"
                  placeholder={`const firebaseConfig = {\n  apiKey: "...",\n  authDomain: "...",\n  databaseURL: "...",\n  projectId: "...",\n  storageBucket: "...",\n  messagingSenderId: "...",\n  appId: "..."\n};`}
                  value={firebaseConfigInput}
                  onChange={(e) => { setFirebaseConfigInput(e.target.value); setConfigError(null); }}
                />
                {configError && <p className="text-red-500 text-xs font-bold flex items-center gap-1"><AlertTriangle size={12} /> {configError}</p>}
                <p className="text-[10px] text-slate-400">Paste the full code block or just the JSON object.</p>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                  <button onClick={onClose} className="px-6 py-3 font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-xl transition-colors">Cancel</button>
                  <button 
                    onClick={handleSaveFirebaseConfig}
                    disabled={!firebaseConfigInput.trim()}
                    className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold px-8 py-3 rounded-xl shadow-lg shadow-indigo-200 transition-all active:scale-95 flex items-center gap-2"
                  >
                    Connect Cloud <ArrowRight size={18} />
                  </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};