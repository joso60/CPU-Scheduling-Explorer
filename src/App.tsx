import { useState, useEffect } from 'react';
import { ModeSimulator } from './components/ModeSimulator';
import { ModeQuiz } from './components/ModeQuiz';
import { ModeKnowledge } from './components/ModeKnowledge';
import { SyncModeSimulator } from './components/SyncModeSimulator';
import { SyncModeQuiz } from './components/SyncModeQuiz';
import { SyncModeKnowledge } from './components/SyncModeKnowledge';
import { ChapterTracePlayer } from './components/ChapterTracePlayer';
import type { ChapterGroup } from './engine/traceEngine';
import {
  Cpu,
  Award,
  BookOpen,
  Sun,
  Moon,
  Laptop,
  Lock,
  GitBranch,
  ShieldAlert,
  Layers,
  HardDrive,
} from 'lucide-react';

const CHAPTER_NAV: Array<{
  id: ChapterGroup;
  code: string;
  label: string;
  subtitle: string;
  icon: typeof Cpu;
  footer: string;
}> = [
  {
    id: 'ch03',
    code: 'Ch 03',
    label: 'Processes & Threads',
    subtitle: 'fork() / exec() / wait() Execution Trees & PCB Context Switches',
    icon: GitBranch,
    footer: 'Process Creation Trees, fork()/exec()/wait(), Process States & PCB Tracing',
  },
  {
    id: 'ch04_08',
    code: 'Ch 04–08',
    label: 'CPU Scheduling',
    subtitle: 'Ready Queue, Gantt Chart, C.T / T.A.T / W.T / R.T & Practice Lab',
    icon: Cpu,
    footer: 'FCFS, SJF, SRTF, Priority (P & NP), Round Robin, MLQ & MLFQ',
  },
  {
    id: 'ch09_12',
    code: 'Ch 09–12',
    label: 'Process Sync',
    subtitle: "Race Condition Registers, Peterson's, CAS, Mutex & Semaphores",
    icon: Lock,
    footer: "Peterson's, Hardware test_and_set/Swap/CAS, Mutex, Semaphores & Deadlock Traps",
  },
  {
    id: 'ch13_15',
    code: 'Ch 13–15',
    label: 'Deadlocks',
    subtitle: "RAG & Claim Edges, Banker's Safety/Request & Deadlock Detection",
    icon: ShieldAlert,
    footer: "Resource Allocation Graph (RAG), Wait-For Graph, Banker's & Deadlock Detection",
  },
  {
    id: 'ch16_18',
    code: 'Ch 16–18',
    label: 'Memory & VM',
    subtitle: 'Contiguous Fits (I.F/E.F), Paging/Segmentation MMU & Page Replacement',
    icon: Layers,
    footer: 'First/Best/Worst Fit, Decimal/Binary Paging, Segmentation, FIFO/Optimal/LRU/LFU/MFU',
  },
  {
    id: 'ch19',
    code: 'Ch 19',
    label: 'Disk Scheduling',
    subtitle: 'Disk Head Trajectory & Active Seek vs Wrap-Jump Accounting',
    icon: HardDrive,
    footer: 'FCFS, SSTF, SCAN, C-SCAN, LOOK & C-LOOK Disk Head Tracing',
  },
];

export function App() {
  const [activeChapter, setActiveChapter] = useState<ChapterGroup>('ch04_08');
  const [activeTab, setActiveTab] = useState<'simulator' | 'quiz' | 'knowledge'>('simulator');
  const [practiceTick, setPracticeTick] = useState(0);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const meta = CHAPTER_NAV.find((c) => c.id === activeChapter) ?? CHAPTER_NAV[1];
  const ActiveIcon = meta.icon;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      {/* Global Top Navbar */}
      <header className="sticky top-0 z-50 backdrop-blur-md bg-white/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 space-y-2.5 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <ActiveIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-white">
                  {meta.code}: {meta.label}
                </h1>
                <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-500/20">
                  CPCS 361 Tracing Lab
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(activeChapter === 'ch04_08' || activeChapter === 'ch09_12') && (
              <nav className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
                <button
                  onClick={() => setActiveTab('simulator')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    activeTab === 'simulator'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ActiveIcon className="h-3.5 w-3.5" />
                  <span>Simulator</span>
                </button>
                <button
                  onClick={() => setActiveTab('quiz')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    activeTab === 'quiz'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Award className="h-3.5 w-3.5" />
                  <span>Practice Mode</span>
                </button>
                <button
                  onClick={() => setActiveTab('knowledge')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    activeTab === 'knowledge'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Theory & Traps</span>
                </button>
              </nav>
            )}

            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              title="Toggle Theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* 6-Chapter Tracing Module Strip */}
        <div className="max-w-7xl mx-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {CHAPTER_NAV.map((ch) => {
            const Icon = ch.icon;
            const active = activeChapter === ch.id;
            return (
              <button
                key={ch.id}
                onClick={() => {
                  setActiveChapter(ch.id);
                  setPracticeTick(0);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono text-[10px] opacity-80">{ch.code}</span>
                <span>{ch.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {activeChapter === 'ch04_08' ? (
          <>
            {activeTab === 'simulator' && <ModeSimulator onOpenPracticeMode={() => setActiveTab('quiz')} />}
            {activeTab === 'quiz' && <ModeQuiz />}
            {activeTab === 'knowledge' && <ModeKnowledge />}
          </>
        ) : activeChapter === 'ch09_12' ? (
          <>
            {activeTab === 'simulator' && <SyncModeSimulator onOpenPracticeMode={() => setActiveTab('quiz')} />}
            {activeTab === 'quiz' && <SyncModeQuiz />}
            {activeTab === 'knowledge' && <SyncModeKnowledge />}
          </>
        ) : (
          <ChapterTracePlayer chapter={activeChapter} practiceIntentTick={practiceTick} />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-4 px-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between max-w-7xl w-full mx-auto">
        <div className="flex items-center gap-1.5">
          <Laptop className="h-3.5 w-3.5" />
          <span>Built for Academic Study &bull; CPCS 361 Operating Systems - I (KAU FCIT)</span>
        </div>
        <div className="flex items-center gap-3">
          <span>{meta.code}</span>
          <span>&bull;</span>
          <span>{meta.footer}</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
