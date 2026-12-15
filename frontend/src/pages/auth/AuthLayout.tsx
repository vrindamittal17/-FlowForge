import { ReactNode } from 'react';

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left brand panel */}
      <div className="hidden lg:flex flex-col justify-between w-[44%] bg-slate-900 text-white p-10">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center">
            <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round">
              <path d="M9 21.5c0-4.5 4-5.5 7-6.5s5-2 5-4.5" />
              <circle cx="9" cy="21.5" r="2.2" fill="white" stroke="none" />
              <circle cx="21" cy="10.5" r="2.2" fill="white" stroke="none" />
            </svg>
          </span>
          <span className="text-xl font-semibold tracking-tight">FlowForge</span>
        </div>
        <div>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Plan projects.<br />Ship work.<br />See progress live.
          </h2>
          <p className="mt-4 text-slate-400 max-w-md text-sm leading-relaxed">
            A team collaboration and project management workspace with real-time updates, Kanban boards and analytics — built on React, Node.js and MongoDB.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4 max-w-md">
            {[['Projects', 'Kanban + lists'], ['Real-time', 'Socket.IO sync'], ['Analytics', 'Live charts']].map(([t, d]) => (
              <div key={t} className="rounded-xl bg-white/5 border border-white/10 p-3">
                <p className="text-sm font-semibold">{t}</p>
                <p className="text-xs text-slate-400 mt-0.5">{d}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-slate-500">© {new Date().getFullYear()} FlowForge</p>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2.5 mb-8 justify-center">
            <span className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center">
              <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round">
                <path d="M9 21.5c0-4.5 4-5.5 7-6.5s5-2 5-4.5" />
                <circle cx="9" cy="21.5" r="2.2" fill="white" stroke="none" />
                <circle cx="21" cy="10.5" r="2.2" fill="white" stroke="none" />
              </svg>
            </span>
            <span className="text-lg font-semibold">FlowForge</span>
          </div>
          <div className="card card-pad sm:p-8">
            <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
            {subtitle && <p className="text-sm text-slate-500 mt-1 mb-5">{subtitle}</p>}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
