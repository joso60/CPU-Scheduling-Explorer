import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Eye,
  GitBranch,
  GraduationCap,
  HardDrive,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  SkipBack,
  SkipForward,
  XCircle,
} from 'lucide-react';
import {
  CH03_FORK_PRESETS,
  CH03_PCB_PRESETS,
  CH13_15_BANKER_PRESETS,
  CH13_15_DETECTION_PRESETS,
  CH13_15_RAG_PRESETS,
  CH16_CONTIGUOUS_PRESETS,
  CH17_ADDRESS_PRESETS,
  CH18_PAGE_PRESETS,
  CH19_DISK_PRESETS,
  type AddressPreset,
  type BankerPreset,
  type ContiguousPreset,
  type DetectionPreset,
  type DiskPreset,
  type ForkPreset,
  type PageReplacementPreset,
  type PCBPreset,
  type RAGPreset,
} from '../data/examPresets';
import {
  generateRandomAddressPreset,
  generateRandomBankerPreset,
  generateRandomContiguousPreset,
  generateRandomDetectionPreset,
  generateRandomDiskPreset,
  generateRandomForkPreset,
  generateRandomPagePreset,
  generateRandomPCBPreset,
  generateRandomRAGPreset,
} from '../data/randomGenerators';
import {
  type AllocationStrategy,
  checkAnswerValue,
  type DiskAlgorithm,
  type PageReplacementAlgorithm,
  traceAddressTranslation,
  traceBanker,
  traceContiguousAllocation,
  traceDeadlockDetection,
  traceDiskScheduling,
  traceForkTree,
  tracePageReplacement,
  tracePCBContextSwitch,
  traceRAG,
  type TraceStepBase,
} from '../engine/traceEngine';

interface ChapterTracePlayerProps {
  chapter: 'ch03' | 'ch13_15' | 'ch16_18' | 'ch19';
  practiceIntentTick?: number;
}

export const ChapterTracePlayer: React.FC<ChapterTracePlayerProps> = ({ chapter, practiceIntentTick = 0 }) => {
  // Sub-module selection per chapter
  const [ch03Sub, setCh03Sub] = useState<'fork' | 'pcb'>('fork');
  const [ch13Sub, setCh13Sub] = useState<'rag' | 'banker' | 'detection'>('banker');
  const [ch16Sub, setCh16Sub] = useState<'contiguous' | 'address' | 'paging'>('paging');

  // Preset indices
  const [forkPresetId, setForkPresetId] = useState(CH03_FORK_PRESETS[0].id);
  const [pcbPresetId, setPcbPresetId] = useState(CH03_PCB_PRESETS[0].id);
  const [ragPresetId, setRagPresetId] = useState(CH13_15_RAG_PRESETS[0].id);
  const [bankerPresetId, setBankerPresetId] = useState(CH13_15_BANKER_PRESETS[0].id);
  const [detectPresetId, setDetectPresetId] = useState(CH13_15_DETECTION_PRESETS[0].id);

  const [contigPresetId, setContigPresetId] = useState(CH16_CONTIGUOUS_PRESETS[0].id);
  const [contigStrategy, setContigStrategy] = useState<AllocationStrategy>('first_fit');
  const [addrPresetId, setAddrPresetId] = useState(CH17_ADDRESS_PRESETS[0].id);
  const [pagePresetId, setPagePresetId] = useState(CH18_PAGE_PRESETS[0].id);
  const [pageAlgo, setPageAlgo] = useState<PageReplacementAlgorithm>('FIFO');
  const [pageFrames, setPageFrames] = useState<number>(3);
  const [customRefString, setCustomRefString] = useState<string>('');

  const [diskPresetId, setDiskPresetId] = useState(CH19_DISK_PRESETS[1].id);
  const [diskAlgo, setDiskAlgo] = useState<DiskAlgorithm>('CLOOK');
  const [diskDir, setDiskDir] = useState<'UP' | 'DOWN'>('UP');
  const [customDiskHead, setCustomDiskHead] = useState<string>('');
  const [customDiskQueue, setCustomDiskQueue] = useState<string>('');

  // Random Exam-Level Preset Overrides per sub-module
  const [randomOverrides, setRandomOverrides] = useState<{
    fork?: ForkPreset;
    pcb?: PCBPreset;
    rag?: RAGPreset;
    banker?: BankerPreset;
    detection?: DetectionPreset;
    contiguous?: ContiguousPreset;
    address?: AddressPreset;
    paging?: PageReplacementPreset;
    disk?: DiskPreset;
  }>({});

  const handleGenerateRandom = () => {
    setIsPlaying(false);
    setStepIdx(0);
    setDirectInputs({});
    setDirectChecked(false);
    setShowSolution(false);
    setGuidedInputs({});
    setGuidedStatus({});

    if (chapter === 'ch03') {
      if (ch03Sub === 'fork') setRandomOverrides((p) => ({ ...p, fork: generateRandomForkPreset() }));
      else setRandomOverrides((p) => ({ ...p, pcb: generateRandomPCBPreset() }));
    } else if (chapter === 'ch13_15') {
      if (ch13Sub === 'rag') setRandomOverrides((p) => ({ ...p, rag: generateRandomRAGPreset() }));
      else if (ch13Sub === 'banker') setRandomOverrides((p) => ({ ...p, banker: generateRandomBankerPreset() }));
      else setRandomOverrides((p) => ({ ...p, detection: generateRandomDetectionPreset() }));
    } else if (chapter === 'ch16_18') {
      if (ch16Sub === 'contiguous') setRandomOverrides((p) => ({ ...p, contiguous: generateRandomContiguousPreset() }));
      else if (ch16Sub === 'address') setRandomOverrides((p) => ({ ...p, address: generateRandomAddressPreset() }));
      else {
        const rp = generateRandomPagePreset();
        setPageFrames(rp.input.frameCount);
        setCustomRefString('');
        setRandomOverrides((p) => ({ ...p, paging: rp }));
      }
    } else {
      const rd = generateRandomDiskPreset();
      setCustomDiskHead('');
      setCustomDiskQueue('');
      setDiskDir(
        rd.input.prevHead !== undefined ? (rd.input.head >= rd.input.prevHead ? 'UP' : 'DOWN') : 'UP'
      );
      setRandomOverrides((p) => ({ ...p, disk: rd }));
    }
  };

  // Playback & Practice Mode State
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceTab, setPracticeTab] = useState<'direct' | 'guided'>('direct');

  // Direct Solve Inputs
  const [directInputs, setDirectInputs] = useState<Record<string, string>>({});
  const [directChecked, setDirectChecked] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  // Guided Self-Trace Prediction Inputs
  const [guidedInputs, setGuidedInputs] = useState<Record<number, string>>({});
  const [guidedStatus, setGuidedStatus] = useState<Record<number, 'correct' | 'wrong'>>({});

  useEffect(() => {
    if (practiceIntentTick > 0) {
      setPracticeMode(true);
      setIsPlaying(false);
    }
  }, [practiceIntentTick]);

  // Reset step & practice state when switching sub-module/preset
  const resetViewer = () => {
    setStepIdx(0);
    setIsPlaying(false);
    setDirectInputs({});
    setDirectChecked(false);
    setShowSolution(false);
    setGuidedInputs({});
    setGuidedStatus({});
  };

  useEffect(() => {
    resetViewer();
  }, [
    chapter,
    ch03Sub,
    ch13Sub,
    ch16Sub,
    forkPresetId,
    pcbPresetId,
    ragPresetId,
    bankerPresetId,
    detectPresetId,
    contigPresetId,
    contigStrategy,
    addrPresetId,
    pagePresetId,
    pageAlgo,
    pageFrames,
    customRefString,
    diskPresetId,
    diskAlgo,
    diskDir,
    customDiskHead,
    customDiskQueue,
  ]);

  // Sync defaults when changing Page / Disk presets
  useEffect(() => {
    const p = CH18_PAGE_PRESETS.find((x) => x.id === pagePresetId);
    if (p) {
      setPageAlgo(p.input.algorithm);
      setPageFrames(p.input.frameCount);
      setCustomRefString('');
    }
  }, [pagePresetId]);

  useEffect(() => {
    const d = CH19_DISK_PRESETS.find((x) => x.id === diskPresetId);
    if (d) {
      setDiskAlgo(d.input.algorithm);
      setDiskDir(
        d.input.direction ?? (d.input.prevHead !== undefined ? (d.input.head >= d.input.prevHead ? 'UP' : 'DOWN') : 'UP')
      );
      setCustomDiskHead('');
      setCustomDiskQueue('');
    }
  }, [diskPresetId]);

  // ============================================================================
  // COMPUTE ACTIVE ENGINE TRACE
  // ============================================================================
  const activeEngine = useMemo(() => {
    if (chapter === 'ch03') {
      if (ch03Sub === 'fork') {
        const preset = randomOverrides.fork ?? CH03_FORK_PRESETS.find((p) => p.id === forkPresetId) ?? CH03_FORK_PRESETS[0];
        return { kind: 'ch03_fork' as const, preset, ...traceForkTree(preset.input) };
      }
      const preset = randomOverrides.pcb ?? CH03_PCB_PRESETS.find((p) => p.id === pcbPresetId) ?? CH03_PCB_PRESETS[0];
      return { kind: 'ch03_pcb' as const, preset, ...tracePCBContextSwitch(preset.initialPCBs, preset.events) };
    }

    if (chapter === 'ch13_15') {
      if (ch13Sub === 'rag') {
        const preset = randomOverrides.rag ?? CH13_15_RAG_PRESETS.find((p) => p.id === ragPresetId) ?? CH13_15_RAG_PRESETS[0];
        return { kind: 'ch13_rag' as const, preset, ...traceRAG(preset.input) };
      }
      if (ch13Sub === 'banker') {
        const preset = randomOverrides.banker ?? CH13_15_BANKER_PRESETS.find((p) => p.id === bankerPresetId) ?? CH13_15_BANKER_PRESETS[0];
        return { kind: 'ch13_banker' as const, preset, ...traceBanker(preset.input) };
      }
      const preset = randomOverrides.detection ?? CH13_15_DETECTION_PRESETS.find((p) => p.id === detectPresetId) ?? CH13_15_DETECTION_PRESETS[0];
      return { kind: 'ch13_detect' as const, preset, ...traceDeadlockDetection(preset.input) };
    }

    if (chapter === 'ch16_18') {
      if (ch16Sub === 'contiguous') {
        const preset = randomOverrides.contiguous ?? CH16_CONTIGUOUS_PRESETS.find((p) => p.id === contigPresetId) ?? CH16_CONTIGUOUS_PRESETS[0];
        return {
          kind: 'ch16_contig' as const,
          preset,
          ...traceContiguousAllocation({ ...preset.input, strategy: contigStrategy }),
        };
      }
      if (ch16Sub === 'address') {
        const preset = randomOverrides.address ?? CH17_ADDRESS_PRESETS.find((p) => p.id === addrPresetId) ?? CH17_ADDRESS_PRESETS[0];
        return { kind: 'ch17_addr' as const, preset, ...traceAddressTranslation(preset.input) };
      }
      const preset = randomOverrides.paging ?? CH18_PAGE_PRESETS.find((p) => p.id === pagePresetId) ?? CH18_PAGE_PRESETS[0];
      const parsedRef = customRefString
        .split(/[,\s]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));
      const referenceString = parsedRef.length >= 2 ? parsedRef : preset.input.referenceString;
      return {
        kind: 'ch18_page' as const,
        preset,
        referenceString,
        ...tracePageReplacement({
          algorithm: pageAlgo,
          frameCount: Math.max(2, Math.min(7, pageFrames)),
          referenceString,
        }),
      };
    }

    // ch19
    const preset = randomOverrides.disk ?? CH19_DISK_PRESETS.find((p) => p.id === diskPresetId) ?? CH19_DISK_PRESETS[0];
    const parsedQ = customDiskQueue
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n) && n >= 0 && n <= preset.input.maxCylinder);
    const parsedH = Number(customDiskHead.trim());
    const head =
      customDiskHead.trim() !== '' && !Number.isNaN(parsedH) && parsedH >= 0 && parsedH <= preset.input.maxCylinder
        ? parsedH
        : preset.input.head;
    const queue = parsedQ.length >= 2 ? parsedQ : preset.input.queue;

    return {
      kind: 'ch19_disk' as const,
      preset,
      diskInput: { ...preset.input, algorithm: diskAlgo, direction: diskDir, head, queue },
      ...traceDiskScheduling({ ...preset.input, algorithm: diskAlgo, direction: diskDir, head, queue }),
    };
  }, [
    chapter,
    ch03Sub,
    ch13Sub,
    ch16Sub,
    forkPresetId,
    pcbPresetId,
    ragPresetId,
    bankerPresetId,
    detectPresetId,
    contigPresetId,
    contigStrategy,
    addrPresetId,
    pagePresetId,
    pageAlgo,
    pageFrames,
    customRefString,
    diskPresetId,
    diskAlgo,
    diskDir,
    customDiskHead,
    customDiskQueue,
    randomOverrides,
  ]);

  const totalSteps = activeEngine.steps.length;
  const clampedIdx = Math.min(stepIdx, Math.max(0, totalSteps - 1));
  const currentStep = activeEngine.steps[clampedIdx] as TraceStepBase;

  // Auto-play timer
  useEffect(() => {
    if (!isPlaying) return;
    if (clampedIdx >= totalSteps - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStepIdx((s) => Math.min(totalSteps - 1, s + 1)), 1350);
    return () => window.clearTimeout(timer);
  }, [isPlaying, clampedIdx, totalSteps]);

  // Arrow keys navigation when not typing in an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setStepIdx((s) => Math.min(totalSteps - 1, s + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setStepIdx((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalSteps]);

  // ============================================================================
  // RENDER CHAPTER SUB-CONTROLS
  // ============================================================================
  const renderTopControls = () => {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Sub-Module Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {chapter === 'ch03' && (
              <>
                <SubPill active={ch03Sub === 'fork'} onClick={() => setCh03Sub('fork')} label="fork() / exec() Tree" />
                <SubPill active={ch03Sub === 'pcb'} onClick={() => setCh03Sub('pcb')} label="PCB & State Transitions" />
              </>
            )}
            {chapter === 'ch13_15' && (
              <>
                <SubPill active={ch13Sub === 'rag'} onClick={() => setCh13Sub('rag')} label="RAG & Avoidance" />
                <SubPill active={ch13Sub === 'banker'} onClick={() => setCh13Sub('banker')} label="Banker's Algorithm" />
                <SubPill active={ch13Sub === 'detection'} onClick={() => setCh13Sub('detection')} label="Deadlock Detection" />
              </>
            )}
            {chapter === 'ch16_18' && (
              <>
                <SubPill active={ch16Sub === 'contiguous'} onClick={() => setCh16Sub('contiguous')} label="Ch 16: Contiguous Fit" />
                <SubPill active={ch16Sub === 'address'} onClick={() => setCh16Sub('address')} label="Ch 17: Address Translation" />
                <SubPill active={ch16Sub === 'paging'} onClick={() => setCh16Sub('paging')} label="Ch 18: Page Replacement" />
              </>
            )}
            {chapter === 'ch19' && (
              <div className="flex flex-wrap items-center gap-1">
                {(['FCFS', 'SSTF', 'SCAN', 'CSCAN', 'CLOOK'] as DiskAlgorithm[]).map((alg) => (
                  <SubPill
                    key={alg}
                    active={diskAlgo === alg}
                    onClick={() => setDiskAlgo(alg)}
                    label={alg === 'CSCAN' ? 'C-SCAN' : alg === 'CLOOK' ? 'C-LOOK' : alg}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right: Preset Selector + Prominent Practice Mode Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            {chapter === 'ch03' && ch03Sub === 'fork' && (
              <select
                value={forkPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, fork: undefined }));
                  setForkPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH03_FORK_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch03' && ch03Sub === 'pcb' && (
              <select
                value={pcbPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, pcb: undefined }));
                  setPcbPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH03_PCB_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch13_15' && ch13Sub === 'rag' && (
              <select
                value={ragPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, rag: undefined }));
                  setRagPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH13_15_RAG_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch13_15' && ch13Sub === 'banker' && (
              <select
                value={bankerPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, banker: undefined }));
                  setBankerPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH13_15_BANKER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch13_15' && ch13Sub === 'detection' && (
              <select
                value={detectPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, detection: undefined }));
                  setDetectPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH13_15_DETECTION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch16_18' && ch16Sub === 'contiguous' && (
              <select
                value={contigPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, contiguous: undefined }));
                  setContigPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH16_CONTIGUOUS_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch16_18' && ch16Sub === 'address' && (
              <select
                value={addrPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, address: undefined }));
                  setAddrPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH17_ADDRESS_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch16_18' && ch16Sub === 'paging' && (
              <select
                value={pagePresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, paging: undefined }));
                  setPagePresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH18_PAGE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}
            {chapter === 'ch19' && (
              <select
                value={diskPresetId}
                onChange={(e) => {
                  setRandomOverrides((p) => ({ ...p, disk: undefined }));
                  setDiskPresetId(e.target.value);
                }}
                className="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {CH19_DISK_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sourceTag} — {p.title}
                  </option>
                ))}
              </select>
            )}

            {/* Generate Random Exam-Level Problem */}
            <button
              onClick={handleGenerateRandom}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 transition-all cursor-pointer"
              title="Generate Random Exam-Level Problem"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Generate Random
            </button>

            {/* Dedicated Practice Mode Button */}
            <button
              onClick={() => {
                setPracticeMode((v) => !v);
                setIsPlaying(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                practiceMode
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-500 shadow-sm'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              {practiceMode ? 'Exit Practice Mode' : 'Practice Mode'}
            </button>
          </div>
        </div>

        {/* Secondary Parameter Controls (Contiguous strategy / Paging algo+frames / Disk direction+custom) */}
        {chapter === 'ch16_18' && ch16Sub === 'contiguous' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Strategy:</span>
            {(['first_fit', 'best_fit', 'worst_fit'] as AllocationStrategy[]).map((s) => (
              <button
                key={s}
                onClick={() => setContigStrategy(s)}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  contigStrategy === s
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {s.replace('_', ' ').toUpperCase()}
              </button>
            ))}
          </div>
        )}

        {chapter === 'ch16_18' && ch16Sub === 'paging' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1">
              {(['FIFO', 'Optimal', 'LRU', 'LFU', 'MFU'] as PageReplacementAlgorithm[]).map((alg) => (
                <button
                  key={alg}
                  onClick={() => setPageAlgo(alg)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                    pageAlgo === alg
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {alg}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
              Frames:
              <input
                type="number"
                min={2}
                max={7}
                value={pageFrames}
                onChange={(e) => setPageFrames(Math.max(2, Math.min(7, Number(e.target.value) || 3)))}
                className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono text-xs"
              />
            </label>
            <input
              type="text"
              placeholder="Custom reference string (e.g. 7,0,1,2,0,3)"
              value={customRefString}
              onChange={(e) => setCustomRefString(e.target.value)}
              className="flex-1 min-w-[200px] px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
            />
          </div>
        )}

        {chapter === 'ch19' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold uppercase text-slate-400 mr-1">Direction:</span>
              {(['UP', 'DOWN'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDiskDir(d)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                    diskDir === d
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {d === 'UP' ? 'UP (Increasing)' : 'DOWN (Decreasing)'}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Custom Head"
              value={customDiskHead}
              onChange={(e) => setCustomDiskHead(e.target.value)}
              className="w-28 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
            />
            <input
              type="text"
              placeholder="Custom Queue (e.g. 98,183,37,122,14)"
              value={customDiskQueue}
              onChange={(e) => setCustomDiskQueue(e.target.value)}
              className="flex-1 min-w-[200px] px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
            />
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // RENDER PRACTICE MODE (DUAL-MODE SOLVING — ZERO MCQS)
  // ============================================================================
  const renderPracticeMode = () => {
    const guidedSteps = activeEngine.steps
      .map((st, idx) => ({ st: st as TraceStepBase, idx }))
      .filter((item) => item.st.predictionPrompt);

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-indigo-200 dark:border-indigo-800/70 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-indigo-500" />
              Exam Practice Mode (Zero MCQs — Fill Values & Trace State)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Source: {activeEngine.preset.sourceTag} — {activeEngine.preset.title}
            </p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
            <button
              onClick={() => setPracticeTab('direct')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                practiceTab === 'direct'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Solve Directly
            </button>
            <button
              onClick={() => setPracticeTab('guided')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                practiceTab === 'guided'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Guided Step-by-Step Self-Trace ({guidedSteps.length})
            </button>
          </div>
        </div>

        {practiceTab === 'guided' ? (
          <div className="space-y-3">
            {guidedSteps.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                Use <strong>Solve Directly</strong> for this preset to fill the final tracing sheet!
              </div>
            ) : (
              guidedSteps.map(({ st, idx }) => {
                const status = guidedStatus[idx];
                const prompt = st.predictionPrompt!;
                return (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-lg border transition-all ${
                      status === 'correct'
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                        : status === 'wrong'
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                        : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        Step {idx}: {st.title}
                      </span>
                      {prompt.hint && status === 'wrong' && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Hint: {prompt.hint}</span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">{prompt.question}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={guidedInputs[idx] ?? ''}
                        onChange={(e) => setGuidedInputs((prev) => ({ ...prev, [idx]: e.target.value }))}
                        placeholder="Type predicted value..."
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                      <button
                        onClick={() => {
                          const ok = checkAnswerValue(guidedInputs[idx] ?? '', prompt.expected, prompt.accept);
                          setGuidedStatus((prev) => ({ ...prev, [idx]: ok ? 'correct' : 'wrong' }));
                        }}
                        className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Check Step
                      </button>
                      <button
                        onClick={() => {
                          setGuidedInputs((prev) => ({ ...prev, [idx]: prompt.expected }));
                          setGuidedStatus((prev) => ({ ...prev, [idx]: 'correct' }));
                        }}
                        className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Reveal
                      </button>
                    </div>
                    {status === 'correct' && (
                      <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {st.action}
                      </p>
                    )}
                    {status === 'wrong' && (
                      <p className="mt-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5 font-medium">
                        <XCircle className="w-3.5 h-3.5" /> Incorrect prediction — verify state variables and try again.
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          renderDirectSolveWorksheet()
        )}
      </div>
    );
  };

  const GradeInput: React.FC<{
    id: string;
    label: string;
    expected: string;
    accept?: string[];
    placeholder?: string;
  }> = ({ id, label, expected, accept, placeholder }) => {
    const val = directInputs[id] ?? '';
    const isOk = directChecked ? checkAnswerValue(val, expected, accept) : null;
    return (
      <div className="space-y-1">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={showSolution ? expected : val}
            onChange={(e) => {
              setShowSolution(false);
              setDirectChecked(false);
              setDirectInputs((prev) => ({ ...prev, [id]: e.target.value }));
            }}
            placeholder={placeholder ?? 'Enter value...'}
            className={`w-full px-2.5 py-1.5 rounded-md border text-xs font-mono bg-white dark:bg-slate-950 ${
              directChecked
                ? isOk
                  ? 'border-emerald-500 ring-1 ring-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500 ring-1 ring-rose-500/40 text-rose-700 dark:text-rose-300'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          />
          {directChecked &&
            (isOk ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
            ))}
        </div>
        {directChecked && !isOk && !showSolution && (
          <p className="text-[11px] font-mono text-rose-600 dark:text-rose-400">Expected: {expected}</p>
        )}
      </div>
    );
  };

  const renderDirectSolveWorksheet = () => {
    const actionBar = (
      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
        <button
          onClick={() => setDirectChecked(true)}
          className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
        >
          Check Answer
        </button>
        <button
          onClick={() => {
            setShowSolution((v) => !v);
            setDirectChecked(false);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          {showSolution ? 'Hide Solution' : 'Reveal Solution'}
        </button>
        <button
          onClick={() => {
            setDirectInputs({});
            setDirectChecked(false);
            setShowSolution(false);
          }}
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
        >
          Clear
        </button>
      </div>
    );

    if (activeEngine.kind === 'ch03_fork') {
      const last = activeEngine.steps[activeEngine.steps.length - 1];
      return (
        <div className="space-y-4">
          <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto">
            {activeEngine.preset.input.codeLines.join('\n')}
          </pre>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GradeInput id="fork_total" label="Total Processes" expected={String(last.totalProcesses)} />
            <GradeInput id="fork_child" label="Newly Created Children" expected={String(last.childProcesses)} />
            <GradeInput id="fork_out" label="Total Printed Lines" expected={String(last.totalOutputs)} />
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch03_pcb') {
      const last = activeEngine.steps[activeEngine.steps.length - 1];
      return (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Trace all {activeEngine.preset.events.length} OS events and report final hardware/PCB state:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GradeInput id="pcb_owner" label="Final Running Process" expected={last.cpuOwner} />
            {last.pcbs.map((pcb) => (
              <GradeInput key={pcb.pid} id={`pcb_st_${pcb.pid}`} label={`Final ${pcb.pid} State`} expected={pcb.state} />
            ))}
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch13_rag') {
      const last = activeEngine.steps[activeEngine.steps.length - 1];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <GradeInput
              id="rag_verdict"
              label="Final Verdict (DEADLOCK / NO_DEADLOCK / SAFE / UNSAFE_DENIED)"
              expected={last.verdict}
              accept={last.verdict === 'NO_DEADLOCK' ? ['no deadlock', 'no', 'safe'] : last.verdict === 'UNSAFE_DENIED' ? ['deny', 'unsafe'] : []}
            />
            <GradeInput
              id="rag_cycle"
              label="Cycle Present? (YES / NO)"
              expected={last.cycleDetected ? 'YES' : 'NO'}
            />
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch13_banker') {
      const last = activeEngine.steps[activeEngine.steps.length - 1];
      const inp = activeEngine.preset.input;
      return (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">Process</th>
                  <th className="px-3 py-2">Allocation ({inp.resourceNames.join(' ')})</th>
                  <th className="px-3 py-2">Max ({inp.resourceNames.join(' ')})</th>
                  <th className="px-3 py-2">Fill Need (comma-sep)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inp.processes.map((p, i) => {
                  const ans = inp.max[i].map((m, j) => m - inp.allocation[i][j]).join(',');
                  return (
                    <tr key={p}>
                      <td className="px-3 py-2 font-bold">{p}</td>
                      <td className="px-3 py-2 font-mono">{inp.allocation[i].join(' ')}</td>
                      <td className="px-3 py-2 font-mono">{inp.max[i].join(' ')}</td>
                      <td className="px-3 py-2">
                        <GradeInput
                          id={`bk_need_${i}`}
                          label=""
                          expected={ans}
                          accept={[ans.replace(/,/g, ' '), `[${ans}]`]}
                          placeholder="e.g. 7,4,3"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GradeInput
              id="bk_safe"
              label="State Verdict (SAFE / UNSAFE)"
              expected={last.isSafe ? 'SAFE' : 'UNSAFE'}
              accept={last.isSafe ? ['yes', 'granted'] : ['no', 'denied']}
            />
            <GradeInput
              id="bk_seq"
              label={last.isSafe ? 'Safe Sequence (comma-sep)' : 'Unfinished Stuck Vector'}
              expected={last.isSafe ? last.safeSequence.join(',') : last.safeSequence.join(',') || 'NONE'}
              accept={last.isSafe ? [last.safeSequence.join(' '), `<${last.safeSequence.join(',')}>`, `<${last.safeSequence.join(', ')}>`] : ['none', 'unsafe']}
              placeholder="e.g. P1,P3,P4,P0,P2"
            />
            <GradeInput
              id="bk_work"
              label="Final Work Vector"
              expected={last.work.join(',')}
              accept={[last.work.join(' '), `[${last.work.join(',')}]`]}
              placeholder="e.g. 10,5,7"
            />
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch13_detect') {
      const last = activeEngine.steps[activeEngine.steps.length - 1];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GradeInput
              id="det_verdict"
              label="Deadlock? (DEADLOCK / NO_DEADLOCK)"
              expected={last.isDeadlocked ? 'DEADLOCK' : 'NO_DEADLOCK'}
              accept={last.isDeadlocked ? ['yes'] : ['no', 'no deadlock']}
            />
            <GradeInput
              id="det_list"
              label={last.isDeadlocked ? 'Deadlocked Processes' : 'Execution Order'}
              expected={last.isDeadlocked ? last.deadlockedProcesses.join(',') : last.executionOrder.join(',')}
              accept={
                last.isDeadlocked
                  ? [last.deadlockedProcesses.join(' ')]
                  : [last.executionOrder.join(' '), `<${last.executionOrder.join(',')}>`]
              }
            />
            <GradeInput
              id="det_work"
              label="Final Work Vector"
              expected={last.work.join(',')}
              accept={[last.work.join(' '), `[${last.work.join(',')}]`]}
            />
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch16_contig') {
      const last = activeEngine.steps[activeEngine.steps.length - 1];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {activeEngine.preset.input.requests.map((req) => {
              const found = last.allocatedMap.find((a) => a.pid === req.pid);
              return (
                <GradeInput
                  key={req.pid}
                  id={`ctg_${req.pid}`}
                  label={`${req.pid} (${req.size}K) Assigned Partition Size`}
                  expected={found ? String(found.partitionSize) : 'UNALLOCATED'}
                  accept={!found ? ['wait', 'none', 'rejected', '-'] : []}
                  placeholder="Size or UNALLOCATED"
                />
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <GradeInput id="ctg_if" label="Total Internal Fragmentation (I.F)" expected={String(last.totalInternalFrag)} />
            <GradeInput id="ctg_ef" label="Total External Fragmentation (E.F)" expected={String(last.externalFrag)} />
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch17_addr') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5">
            {activeEngine.steps.map((st, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 items-end">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">{st.inputLabel}</div>
                <GradeInput id={`addr_split_${idx}`} label="Page/Seg + Offset (e.g. p=0,d=2)" expected={`${st.splitLeft},${st.splitRight}`} accept={[`${st.splitLeft} ${st.splitRight}`]} />
                <GradeInput
                  id={`addr_pa_${idx}`}
                  label="Physical Address (or TRAP)"
                  expected={st.isTrap ? 'TRAP' : st.physicalAddress.split(' ')[0]}
                  accept={st.isTrap ? ['error', 'fault', 'addressing error', 'invalid'] : [st.physicalAddress]}
                />
              </div>
            ))}
          </div>
          {actionBar}
        </div>
      );
    }

    if (activeEngine.kind === 'ch18_page') {
      const faultString = activeEngine.steps.map((s) => (s.isFault ? 'F' : 'H')).join('');
      return (
        <div className="space-y-4">
          <p className="text-xs font-mono bg-slate-950 text-slate-200 p-2.5 rounded-lg overflow-x-auto">
            Reference String ({pageAlgo}, {pageFrames} frames): {activeEngine.referenceString.join(', ')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GradeInput id="pg_faults" label="Total Page Faults" expected={String(activeEngine.totalFaults)} />
            <GradeInput id="pg_hits" label="Total Page Hits" expected={String(activeEngine.totalHits)} />
            <GradeInput
              id="pg_seq"
              label="Fault/Hit Sequence (F/H string)"
              expected={faultString}
              placeholder="e.g. FFFHFF..."
            />
          </div>
          {actionBar}
        </div>
      );
    }

    // ch19_disk
    return (
      <div className="space-y-4">
        <p className="text-xs font-mono bg-slate-950 text-slate-200 p-2.5 rounded-lg overflow-x-auto">
          {diskAlgo} | Head={activeEngine.diskInput.head} | Dir={diskDir} | Queue: {activeEngine.diskInput.queue.join(', ')}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <GradeInput
            id="dk_order"
            label="Full Head Path (comma-separated)"
            expected={activeEngine.order.join(',')}
            accept={[activeEngine.order.join(' '), activeEngine.order.join('->')]}
          />
          <GradeInput
            id="dk_seek"
            label="Total Active Seek Distance (Cylinders)"
            expected={String(activeEngine.activeSeek)}
          />
        </div>
        {actionBar}
      </div>
    );
  };

  // ============================================================================
  // CHAPTER VISUAL STAGE RENDERERS
  // ============================================================================
  const renderVisualStage = () => {
    // 1. CH 03 FORK TREE
    if (activeEngine.kind === 'ch03_fork') {
      const st = activeEngine.steps[clampedIdx];
      return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Code View */}
          <div className="lg:col-span-5 bg-slate-950 rounded-xl border border-slate-800 p-4 font-mono text-xs space-y-1">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold mb-2">C Process Creation Code</div>
            {activeEngine.preset.input.codeLines.map((line, i) => {
              const lineNum = i + 1;
              const active = st.activeLines.includes(lineNum);
              return (
                <div
                  key={lineNum}
                  className={`flex items-center gap-2 px-2 py-1 rounded ${
                    active ? 'bg-indigo-500/25 border-l-2 border-indigo-400 text-white font-semibold' : 'text-slate-400'
                  }`}
                >
                  <span className="w-5 text-slate-600 select-none">{lineNum}</span>
                  {active && <ArrowRight className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                  <span className="whitespace-pre">{line}</span>
                </div>
              );
            })}
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800 mt-3 text-center">
              <div className="bg-slate-900 rounded-lg p-2">
                <div className="text-[10px] text-slate-400">TOTAL PROCS</div>
                <div className="text-lg font-bold text-indigo-400">{st.totalProcesses}</div>
              </div>
              <div className="bg-slate-900 rounded-lg p-2">
                <div className="text-[10px] text-slate-400">CHILDREN</div>
                <div className="text-lg font-bold text-emerald-400">{st.childProcesses}</div>
              </div>
              <div className="bg-slate-900 rounded-lg p-2">
                <div className="text-[10px] text-slate-400">OUTPUTS</div>
                <div className="text-lg font-bold text-amber-400">{st.totalOutputs}</div>
              </div>
            </div>
          </div>

          {/* Live Process Hierarchy */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-indigo-500" />
              Process Hierarchy & Live States
            </div>
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {st.nodes.map((n) => {
                const isActive = st.activePids.includes(n.pid);
                return (
                  <div
                    key={n.pid}
                    style={{ marginLeft: `${Math.min(n.depth * 20, 80)}px` }}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                      isActive
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-700'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{n.name}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        PID:{n.pid} {n.ppid ? `← PPID:${n.ppid}` : '(Root)'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {n.outputs.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-mono text-[10px]">
                          out×{n.outputs.length}
                        </span>
                      )}
                      <StateBadge state={n.state} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // 2. CH 03 PCB CONTEXT SWITCH
    if (activeEngine.kind === 'ch03_pcb') {
      const st = activeEngine.steps[clampedIdx];
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-slate-950 text-white rounded-xl p-4 border border-slate-800">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold mb-1">CPU Execution Owner</div>
              <div className="text-lg font-bold text-indigo-400 flex items-center gap-2">
                <Cpu className="w-4 h-4" /> {st.cpuOwner}
              </div>
              {st.ioOwner && <div className="mt-1 text-xs text-emerald-400 font-mono">Parallel I/O: {st.ioOwner}</div>}
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold mb-1">Ready Queue</div>
              <div className="flex flex-wrap gap-1.5">
                {st.readyQueue.length > 0 ? st.readyQueue.map((p) => (
                  <span key={p} className="px-2.5 py-1 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono text-xs font-bold">{p}</span>
                )) : <span className="text-xs text-slate-400 italic">Empty</span>}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold mb-1">Waiting / Device Queue</div>
              <div className="flex flex-wrap gap-1.5">
                {st.waitingQueue.length > 0 ? st.waitingQueue.map((p) => (
                  <span key={p} className="px-2.5 py-1 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-mono text-xs font-bold">{p}</span>
                )) : <span className="text-xs text-slate-400 italic">Empty</span>}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">PCB PID</th>
                  <th className="px-4 py-2.5">Process State</th>
                  <th className="px-4 py-2.5">Program Counter (PC)</th>
                  <th className="px-4 py-2.5">CPU Registers</th>
                  <th className="px-4 py-2.5">Location / Queue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {st.pcbs.map((pcb) => (
                  <tr key={pcb.pid}>
                    <td className="px-4 py-2.5 font-mono font-bold">{pcb.pid}</td>
                    <td className="px-4 py-2.5"><StateBadge state={pcb.state} /></td>
                    <td className="px-4 py-2.5 font-mono text-indigo-600 dark:text-indigo-400">{pcb.pc}</td>
                    <td className="px-4 py-2.5 font-mono">{pcb.registers}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{pcb.priorityOrQueue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // 3. CH 13-15 RAG / AVOIDANCE GRAPH
    if (activeEngine.kind === 'ch13_rag') {
      const st = activeEngine.steps[clampedIdx];
      const coords = new Map<string, { x: number; y: number }>();
      st.processes.forEach((p) => coords.set(p.id, { x: p.x, y: p.y }));
      st.resources.forEach((r) => coords.set(r.id, { x: r.x, y: r.y }));

      return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-slate-950 rounded-xl border border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Resource Allocation & Claim Graph SVG
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  st.verdict === 'DEADLOCK' || st.verdict === 'UNSAFE_DENIED'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                {st.verdict.replace('_', ' ')}
              </span>
            </div>
            <svg viewBox="0 0 520 240" className="w-full h-60 bg-slate-900/60 rounded-lg border border-slate-800">
              <defs>
                <marker id="arrow-normal" markerWidth="8" markerHeight="8" refX="16" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L8,3 z" fill="#818cf8" />
                </marker>
                <marker id="arrow-alert" markerWidth="8" markerHeight="8" refX="16" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L8,3 z" fill="#f43f5e" />
                </marker>
              </defs>
              {st.edges.map((e, i) => {
                const a = coords.get(e.from);
                const b = coords.get(e.to);
                if (!a || !b) return null;
                const isCycleEdge =
                  st.cycleDetected &&
                  st.cycleDetected.includes(e.from) &&
                  st.cycleDetected.includes(e.to);
                const color = e.highlighted || isCycleEdge ? '#f43f5e' : e.kind === 'claim' ? '#94a3b8' : '#818cf8';
                return (
                  <line
                    key={i}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={color}
                    strokeWidth={e.highlighted || isCycleEdge ? 2.6 : 1.7}
                    strokeDasharray={e.kind === 'claim' ? '5 4' : undefined}
                    markerEnd={e.highlighted || isCycleEdge ? 'url(#arrow-alert)' : 'url(#arrow-normal)'}
                  />
                );
              })}

              {/* Processes (Circles) */}
              {st.processes.map((p) => (
                <g key={p.id}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={21}
                    fill={p.finished ? '#064e3b' : '#1e1b4b'}
                    stroke={p.finished ? '#10b981' : '#6366f1'}
                    strokeWidth={2}
                  />
                  <text x={p.x} y={p.y + 4} textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="700">
                    {p.id}
                  </text>
                </g>
              ))}

              {/* Resources (Squares with instance dots) */}
              {st.resources.map((r) => (
                <g key={r.id}>
                  <rect
                    x={r.x - 22}
                    y={r.y - 20}
                    width={44}
                    height={40}
                    rx={6}
                    fill="#0f172a"
                    stroke="#38bdf8"
                    strokeWidth={2}
                  />
                  <text x={r.x} y={r.y - 4} textAnchor="middle" fill="#bae6fd" fontSize="11" fontWeight="700">
                    {r.id}
                  </text>
                  {Array.from({ length: r.instances }).map((_, dotIdx) => (
                    <circle
                      key={dotIdx}
                      cx={r.x - ((r.instances - 1) * 9) / 2 + dotIdx * 9}
                      cy={r.y + 9}
                      r={3}
                      fill="#38bdf8"
                    />
                  ))}
                </g>
              ))}
            </svg>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Wait-For Pairs & Cycle Analysis</div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs font-mono">
              {st.cycleDetected ? (
                <span className="text-rose-600 dark:text-rose-400 font-bold">
                  Cycle: {st.cycleDetected.join(' → ')}
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">No Directed Cycle</span>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">Wait-For Reduction (Process → Process)</div>
              {st.waitForPairs.length === 0 ? (
                <div className="text-xs text-slate-400 italic">No active blocking wait pairs.</div>
              ) : (
                st.waitForPairs.map((pair, idx) => (
                  <div key={idx} className="text-xs font-mono bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded">
                    {pair.from} waits for {pair.to} (via {pair.via})
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    // 4. CH 13-15 BANKER'S ALGORITHM & DEADLOCK DETECTION TABLES
    if (activeEngine.kind === 'ch13_banker' || activeEngine.kind === 'ch13_detect') {
      const isBanker = activeEngine.kind === 'ch13_banker';
      const st = activeEngine.steps[clampedIdx] as any;
      const inp = activeEngine.preset.input as any;
      const secondMatrix = isBanker ? inp.max : inp.request;
      const secondTitle = isBanker ? 'Max' : 'Request';

      return (
        <div className="space-y-4">
          {/* Top Metrics Banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-slate-950 text-white rounded-xl p-3.5 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                Current Work Vector ({inp.resourceNames.join(', ')})
              </div>
              <div className="text-lg font-mono font-bold text-indigo-400 mt-0.5">[ {st.work.join(' , ')} ]</div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                {isBanker ? 'Safe Sequence So Far' : 'Finished Order'}
              </div>
              <div className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                &lt; {(isBanker ? st.safeSequence : st.executionOrder).join(', ') || '...'} &gt;
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Verdict</div>
              <div className="text-sm font-bold mt-1">
                {isBanker ? (
                  st.isSafe === null ? (
                    <span className="text-amber-500">SCANNING...</span>
                  ) : st.isSafe ? (
                    <span className="text-emerald-600">SAFE STATE</span>
                  ) : (
                    <span className="text-rose-600">UNSAFE STATE</span>
                  )
                ) : st.isDeadlocked === null ? (
                  <span className="text-amber-500">DETECTING...</span>
                ) : st.isDeadlocked ? (
                  <span className="text-rose-600">DEADLOCK: {st.deadlockedProcesses.join(', ')}</span>
                ) : (
                  <span className="text-emerald-600">NO DEADLOCK</span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Process Matrices Table */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Proc</th>
                    <th className="px-3 py-2">Alloc</th>
                    <th className="px-3 py-2">{secondTitle}</th>
                    {isBanker && <th className="px-3 py-2">Need</th>}
                    <th className="px-3 py-2">Finish</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                  {inp.processes.map((p: string, i: number) => {
                    const checking = st.checkingIndex === i;
                    const done = st.finish[i];
                    return (
                      <tr
                        key={p}
                        className={
                          checking
                            ? 'bg-indigo-50 dark:bg-indigo-950/40'
                            : done
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                            : ''
                        }
                      >
                        <td className="px-3 py-2 font-bold">{p}</td>
                        <td className="px-3 py-2">{(isBanker ? st.allocation[i] : inp.allocation[i]).join(' ')}</td>
                        <td className="px-3 py-2">{secondMatrix[i].join(' ')}</td>
                        {isBanker && <td className="px-3 py-2 font-bold text-indigo-600 dark:text-indigo-400">{st.need[i].join(' ')}</td>}
                        <td className="px-3 py-2">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${done ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>
                            {done ? 'T' : 'F'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Dr. Asaad Exam Work/Finish Step Trace Table */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                Work & Finish Execution Trace Table
              </div>
              <table className="w-full text-xs text-left font-mono">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                  <tr>
                    <th className="px-2.5 py-2">#</th>
                    <th className="px-2.5 py-2">Proc</th>
                    <th className="px-2.5 py-2">Work Before</th>
                    <th className="px-2.5 py-2">New Work</th>
                    <th className="px-2.5 py-2">Finish Vector</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {st.examRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-400 font-sans">
                        No process released resources yet in this step.
                      </td>
                    </tr>
                  ) : (
                    st.examRows.map((row: any) => (
                      <tr key={row.stepNum}>
                        <td className="px-2.5 py-2">{row.stepNum}</td>
                        <td className="px-2.5 py-2 font-bold text-indigo-600 dark:text-indigo-400">{row.process}</td>
                        <td className="px-2.5 py-2">[{row.workBefore.join(',')}]</td>
                        <td className="px-2.5 py-2 font-bold text-emerald-600 dark:text-emerald-400">[{row.workAfter.join(',')}]</td>
                        <td className="px-2.5 py-2">[{row.finishSnapshot.map((b: boolean) => (b ? 'T' : 'F')).join(',')}]</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    // 5. CH 16 CONTIGUOUS MEMORY
    if (activeEngine.kind === 'ch16_contig') {
      const st = activeEngine.steps[clampedIdx];
      return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Physical Memory Partition Map</div>
            {st.blocks.map((blk) => {
              const isChosen = blk.id === st.chosenBlockId;
              const styleMap: Record<string, string> = {
                free: 'bg-slate-100 dark:bg-slate-800/70 border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300',
                occupied_os: 'bg-slate-900 text-white border-slate-700',
                occupied_busy: 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-400',
                allocated_proc: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 text-indigo-800 dark:text-indigo-200 font-semibold',
              };
              return (
                <div
                  key={blk.id}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-all ${styleMap[blk.kind]} ${
                    isChosen ? 'ring-2 ring-emerald-500' : ''
                  }`}
                >
                  <span className="font-mono">{blk.label}</span>
                  <div className="flex items-center gap-3 font-mono">
                    {blk.internalFrag !== undefined && blk.internalFrag > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                        I.F = {blk.internalFrag}K
                      </span>
                    )}
                    <span className="font-bold">{blk.size} KB</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center">
                <div className="text-[10px] font-bold text-slate-400">INTERNAL FRAG</div>
                <div className="text-lg font-mono font-bold text-amber-600 dark:text-amber-400">{st.totalInternalFrag}K</div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center">
                <div className="text-[10px] font-bold text-slate-400">EXTERNAL FRAG</div>
                <div className="text-lg font-mono font-bold text-rose-600 dark:text-rose-400">{st.externalFrag}K</div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center">
                <div className="text-[10px] font-bold text-slate-400">FREE HOLES</div>
                <div className="text-lg font-mono font-bold text-emerald-600 dark:text-emerald-400">{st.totalFreeRemaining}K</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Queue & Unallocated Processes</div>
              <div className="flex flex-wrap gap-1.5">
                {activeEngine.preset.input.requests.map((r) => {
                  const isDone = st.allocatedMap.some((a) => a.pid === r.pid);
                  const isFail = st.unallocated.some((u) => u.pid === r.pid);
                  return (
                    <span
                      key={r.pid}
                      className={`px-2.5 py-1 rounded text-xs font-mono font-bold border ${
                        isDone
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-700 dark:text-emerald-300'
                          : isFail
                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 text-rose-700 dark:text-rose-300'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {r.pid}: {r.size}K
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // 6. CH 17 ADDRESS TRANSLATION
    if (activeEngine.kind === 'ch17_addr') {
      const st = activeEngine.steps[clampedIdx];
      return (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
            <div className="p-3.5 rounded-lg bg-slate-950 text-white border border-slate-800 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-bold">Logical Address</div>
              <div className="text-base font-mono font-bold text-indigo-400 mt-1">{st.inputLabel}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-center">
              <div className="text-[10px] uppercase text-indigo-500 font-bold">Split Components</div>
              <div className="text-sm font-mono font-bold text-slate-900 dark:text-white mt-1">
                {st.splitLeft} | {st.splitRight}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-bold">
                Table Lookup {st.tlbStatus && st.tlbStatus !== 'N/A' ? `(TLB: ${st.tlbStatus})` : ''}
              </div>
              <div className="text-sm font-mono font-bold text-slate-800 dark:text-slate-100 mt-1">{st.lookupResult}</div>
            </div>
            <div
              className={`p-3.5 rounded-lg border text-center ${
                st.isTrap
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <div className="text-[10px] uppercase font-bold">Physical Address</div>
              <div className="text-base font-mono font-bold mt-1">{st.physicalAddress}</div>
            </div>
          </div>
        </div>
      );
    }

    // 7. CH 18 PAGE REPLACEMENT MATRIX
    if (activeEngine.kind === 'ch18_page') {
      const steps = activeEngine.steps;
      const visibleSteps = steps.slice(0, clampedIdx + 1);
      const isCounterAlgo = pageAlgo === 'LFU' || pageAlgo === 'MFU';
      const cur = steps[clampedIdx];

      return (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Layers className="w-4 h-4 text-indigo-500" />
              {pageAlgo} Page Replacement Table ({pageFrames} Frames)
            </div>
            <div className="flex items-center gap-4 text-xs font-mono font-bold">
              <span className="text-rose-600 dark:text-rose-400">Faults: {cur.cumulativeFaults}</span>
              <span className="text-emerald-600 dark:text-emerald-400">Hits: {cur.cumulativeHits}</span>
              <span className="text-indigo-600 dark:text-indigo-400">
                Fault Rate: {((cur.cumulativeFaults / (clampedIdx + 1)) * 100).toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Visual Scan & Strikethrough Strip (FIFO / LRU / Optimal) */}
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-indigo-300">
                {pageAlgo === 'Optimal'
                  ? 'Forward Lookahead Scan → (Underline = Next Future Use, Rose = Furthest Victim)'
                  : pageAlgo === 'LRU'
                  ? 'Backward Recency Scan ← (Strikethrough = Old Duplicate / Evicted, Green = Active)'
                  : pageAlgo === 'FIFO'
                  ? 'FIFO Trace ← (Underline = Repeated While in Frames ONLY, Strikethrough = Evicted)'
                  : 'Reference String Trace (Strikethrough = Processed)'}
              </span>
              <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
                <span className="text-emerald-300">Active</span>
                <span className="underline decoration-2 decoration-amber-400 text-amber-300">
                  {pageAlgo === 'Optimal' ? 'Lookahead' : 'Repeated'}
                </span>
                <span className="line-through text-rose-400">Evicted</span>
                <span className="line-through text-slate-500">Old/Done</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
              {steps.map((s, col) => {
                const mk = cur.refMarkers[col];
                const cls =
                  mk === 'current_repeated'
                    ? 'bg-indigo-600 text-white font-bold ring-2 ring-amber-300 underline decoration-2 decoration-amber-300 underline-offset-2'
                    : mk === 'current'
                    ? 'bg-indigo-600 text-white font-bold ring-2 ring-indigo-300'
                    : mk === 'victim_repeated'
                    ? 'bg-rose-500/25 text-rose-300 font-bold line-through underline decoration-2 decoration-rose-400 underline-offset-2 border border-rose-500/50'
                    : mk === 'victim'
                    ? `bg-rose-500/25 text-rose-300 font-bold border border-rose-500/50 ${
                        pageAlgo === 'Optimal' ? 'underline decoration-2 decoration-rose-400 underline-offset-2' : 'line-through'
                      }`
                    : mk === 'resident_repeated'
                    ? 'bg-emerald-500/20 text-emerald-300 font-bold underline decoration-2 decoration-amber-400 underline-offset-2 border border-emerald-500/40'
                    : mk === 'resident_active'
                    ? 'bg-emerald-500/15 text-emerald-300 font-semibold border border-emerald-500/30'
                    : mk === 'superseded'
                    ? 'bg-slate-900 text-slate-500 line-through opacity-55 border border-slate-800'
                    : 'bg-slate-900 text-slate-300 border border-slate-800';
                return (
                  <button
                    key={col}
                    onClick={() => setStepIdx(col)}
                    className={`px-2 py-1 rounded cursor-pointer transition-all ${cls}`}
                    title={`t=${col}: Page ${s.referencedPage}`}
                  >
                    {s.referencedPage}
                  </button>
                );
              })}
            </div>
            {cur.scanSummary && (
              <div className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2.5 py-1.5">
                {cur.scanSummary}
              </div>
            )}
          </div>

          <div className="overflow-x-auto pb-2">
            <table className="border-collapse text-xs font-mono text-center min-w-full">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-slate-900/80 text-[10px] text-slate-400">
                  <th className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 text-left font-bold">Step</th>
                  {steps.map((_, col) => (
                    <th key={col} className="px-1.5 py-1 border border-slate-200 dark:border-slate-700 font-normal">
                      {col}
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-50 dark:bg-slate-800">
                  <th className="px-2.5 py-2 border border-slate-200 dark:border-slate-700 text-left">Ref</th>
                  {steps.map((s, col) => {
                    const mk = cur.refMarkers[col];
                    return (
                      <th
                        key={col}
                        onClick={() => setStepIdx(col)}
                        className={`px-2 py-2 border border-slate-200 dark:border-slate-700 cursor-pointer transition-colors ${
                          col === clampedIdx
                            ? mk === 'current_repeated'
                              ? 'bg-indigo-600 text-white font-bold underline decoration-2 decoration-amber-300 underline-offset-2'
                              : 'bg-indigo-600 text-white font-bold'
                            : mk === 'victim_repeated'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 line-through underline decoration-2 underline-offset-2'
                            : mk === 'victim'
                            ? `bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 ${
                                pageAlgo === 'Optimal' ? 'underline decoration-2 underline-offset-2' : 'line-through'
                              }`
                            : mk === 'resident_repeated'
                            ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 underline decoration-2 decoration-amber-500 underline-offset-2'
                            : mk === 'resident_active'
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                            : mk === 'superseded'
                            ? 'text-slate-400 line-through'
                            : 'text-slate-400'
                        }`}
                      >
                        {s.referencedPage}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: pageFrames }).map((_, frameIdx) => (
                  <tr key={frameIdx}>
                    <td className="px-2.5 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-bold text-left text-[11px]">
                      F{frameIdx}
                    </td>
                    {steps.map((_, col) => {
                      const shown = col <= clampedIdx ? visibleSteps[col] : null;
                      const slot = shown?.frames[frameIdx];
                      const activeCol = col === clampedIdx;
                      return (
                        <td
                          key={col}
                          className={`px-1.5 py-2 border border-slate-200 dark:border-slate-700 ${
                            activeCol
                              ? shown?.isFault
                                ? 'bg-rose-50 dark:bg-rose-950/30 font-bold'
                                : 'bg-emerald-50 dark:bg-emerald-950/30 font-bold'
                              : ''
                          }`}
                        >
                          {slot && slot.page !== null ? (
                            <div className="flex flex-col items-center">
                              <span>{slot.page}</span>
                              {isCounterAlgo && (
                                <span className="text-[9px] text-indigo-500 dark:text-indigo-400">c={slot.counter}</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr>
                  <td className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-bold text-left text-[11px]">
                    Result
                  </td>
                  {steps.map((s, col) => (
                    <td
                      key={col}
                      className={`px-1.5 py-1.5 border border-slate-200 dark:border-slate-700 text-[10px] font-bold ${
                        col > clampedIdx
                          ? 'text-slate-300 dark:text-slate-700'
                          : s.isFault
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {col <= clampedIdx ? (s.isFault ? 'F' : '-') : ''}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // 8. CH 19 DISK SCHEDULING SVG HEAD PLOT (Slide-Exact Layout: Evenly Spaced Axis + Clean Right Seek Column)
    const st = activeEngine.steps[clampedIdx];
    const maxCyl = activeEngine.diskInput.maxCylinder;
    const allStops = st.pathSoFar;
    const keyCylinders = Array.from(
      new Set([0, maxCyl, activeEngine.diskInput.head, ...activeEngine.diskInput.queue, ...allStops])
    ).sort((a, b) => a - b);

    const padX = 44;
    const colGap = 64;
    const rightColW = 148;
    const plotWidth = Math.max(660, padX * 2 + Math.max(1, keyCylinders.length - 1) * colGap);
    const width = plotWidth + rightColW;
    const rowGap = 32;
    const startY = 66;
    const height = Math.max(250, startY + activeEngine.steps.length * rowGap + 38);

    // Evenly-spaced ordinal X coordinates (exact Dr. Asaad Slide 19 layout — zero overlap!)
    const cylToX = new Map<number, number>();
    const innerWidth = plotWidth - padX * 2;
    keyCylinders.forEach((cyl, idx) => {
      const ratio = keyCylinders.length > 1 ? idx / (keyCylinders.length - 1) : 0.5;
      cylToX.set(cyl, padX + ratio * innerWidth);
    });
    const toX = (cyl: number) => cylToX.get(cyl) ?? padX;

    // Group contiguous same-direction active segments into sweep totals (like Slide 16: 1631 + 44 = 1675)
    const sweeps: Array<{ start: number; end: number; dist: number }> = [];
    for (const seg of st.segments) {
      if (seg.isWrapReturn) continue;
      const dirSign = seg.to >= seg.from ? 1 : -1;
      const last = sweeps[sweeps.length - 1];
      if (last && last.end === seg.from && (last.end >= last.start ? 1 : -1) === dirSign) {
        last.end = seg.to;
        last.dist += seg.distance;
      } else {
        sweeps.push({ start: seg.from, end: seg.to, dist: seg.distance });
      }
    }

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <HardDrive className="w-4 h-4 text-indigo-500" />
            Disk Head Trajectory (0 .. {maxCyl}) — Slide Layout
          </div>
          <div className="flex items-center gap-4 text-xs font-mono font-bold">
            <span className="text-emerald-600 dark:text-emerald-400">Total Seek Time: {st.activeSeekSoFar} cylinders</span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ minWidth: `${Math.min(width, 980)}px` }}
            className="w-full h-auto block"
          >
            <defs>
              <marker id="disk-arrow" markerWidth="8" markerHeight="8" refX="9" refY="3.5" orient="auto">
                <path d="M0,0.5 L0,6.5 L7.5,3.5 z" fill="#f97316" />
              </marker>
              <marker id="disk-arrow-wrap" markerWidth="7" markerHeight="7" refX="8" refY="3" orient="auto">
                <path d="M0,0.5 L0,5.5 L6.5,3 z" fill="#94a3b8" />
              </marker>
            </defs>

            {/* Right Seek Column Divider & Header */}
            <line x1={plotWidth} y1={14} x2={plotWidth} y2={height - 14} stroke="#1e293b" strokeWidth={1.5} />
            <text
              x={plotWidth + rightColW / 2}
              y={24}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="10"
              fontFamily="monospace"
              fontWeight="700"
            >
              STEP SEEK
            </text>

            {/* Top Horizontal Cylinder Axis Line */}
            <line x1={padX - 16} y1={38} x2={plotWidth - padX + 16} y2={38} stroke="#475569" strokeWidth={2} />

            {/* Evenly Spaced Cylinder Columns & Clear Non-Overlapping Labels */}
            {keyCylinders.map((c) => {
              const x = toX(c);
              const isHead = c === activeEngine.diskInput.head;
              const isEndpoint = c === 0 || c === maxCyl;
              return (
                <g key={c}>
                  <line x1={x} y1={38} x2={x} y2={height - 28} stroke="#1e293b" strokeWidth={1} strokeDasharray="3 4" />
                  <line x1={x} y1={33} x2={x} y2={43} stroke={isHead ? '#10b981' : '#64748b'} strokeWidth={2} />
                  <text
                    x={x}
                    y={24}
                    textAnchor="middle"
                    fill={isHead ? '#34d399' : isEndpoint ? '#94a3b8' : '#f1f5f9'}
                    fontSize="11.5"
                    fontFamily="monospace"
                    fontWeight={isHead ? '800' : '600'}
                  >
                    {c}
                  </text>
                </g>
              );
            })}

            {/* Clean Trajectory Segments (Zero Clutter on Lines!) + Right-Column Step Seek */}
            {st.segments.map((seg, i) => {
              const x1 = toX(seg.from);
              const y1 = startY + i * rowGap;
              const x2 = toX(seg.to);
              const y2 = startY + (i + 1) * rowGap;
              const rowMidY = (y1 + y2) / 2 + 3.5;
              return (
                <g key={i}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={seg.isWrapReturn ? '#64748b' : '#f97316'}
                    strokeWidth={seg.isWrapReturn ? 1.8 : 2.5}
                    strokeDasharray={seg.isWrapReturn ? '6 5' : undefined}
                    markerEnd={seg.isWrapReturn ? 'url(#disk-arrow-wrap)' : 'url(#disk-arrow)'}
                  />
                  {/* Dedicated Right Column Seek Entry — Never Overlaps Chart */}
                  <text
                    x={plotWidth + rightColW - 14}
                    y={rowMidY}
                    textAnchor="end"
                    fill={seg.isWrapReturn ? '#64748b' : '#fb923c'}
                    fontSize="10.5"
                    fontFamily="monospace"
                    fontWeight={seg.isWrapReturn ? '500' : '700'}
                  >
                    {seg.isWrapReturn ? 'return (not counted)' : `+${seg.distance}`}
                  </text>
                </g>
              );
            })}

            {/* Points with Minimal Non-Colliding Labels */}
            {allStops.map((c, i) => {
              const x = toX(c);
              const y = startY + i * rowGap;
              const isCurrent = i === allStops.length - 1;
              const nextX = i < allStops.length - 1 ? toX(allStops[i + 1]) : x;
              const prevX = i > 0 ? toX(allStops[i - 1]) : x;
              // Place label on the open side away from the trajectory line
              const goingRight = i < allStops.length - 1 ? nextX >= x : x >= prevX;
              const labelX = goingRight ? x - 9 : x + 9;
              const anchor = goingRight ? 'end' : 'start';
              return (
                <g key={i}>
                  <circle
                    cx={x}
                    cy={y}
                    r={isCurrent ? 5.5 : 4}
                    fill={isCurrent ? '#10b981' : '#f97316'}
                    stroke="#020617"
                    strokeWidth={1.5}
                  />
                  <text
                    x={labelX}
                    y={y + 4}
                    textAnchor={anchor}
                    fill={isCurrent ? '#6ee7b7' : '#e2e8f0'}
                    fontSize="10"
                    fontFamily="monospace"
                    fontWeight="700"
                  >
                    {c}
                  </text>
                </g>
              );
            })}

            {/* Bottom-Right Total Seek Banner (Exact Slide 16 Style) */}
            <line x1={plotWidth + 12} y1={height - 30} x2={width - 12} y2={height - 30} stroke="#334155" strokeWidth={1.5} />
            <text
              x={plotWidth + rightColW - 14}
              y={height - 13}
              textAnchor="end"
              fill="#38bdf8"
              fontSize="12"
              fontFamily="monospace"
              fontWeight="800"
            >
              Total: {st.activeSeekSoFar}
            </text>
          </svg>
        </div>

        {/* Step-by-Step & Sweep Shortcut Calculation (Exact Dr. Asaad Slide 14 / 16 Style) */}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Seek Time Calculation (Return Jumps Not Counted)
          </div>
          {st.segments.length === 0 ? (
            <div className="text-xs font-mono text-slate-400">Head starts at {activeEngine.diskInput.head}. Press Next to trace cylinder movements.</div>
          ) : (
            <div className="space-y-1.5 text-xs font-mono">
              {sweeps.length > 0 && sweeps.length < st.segments.filter((s) => !s.isWrapReturn).length && (
                <div className="text-sky-600 dark:text-sky-400 font-bold">
                  Slide Shortcut (By Sweep):{' '}
                  {sweeps.map((sw) => `|${sw.end} - ${sw.start}|`).join(' + ')} ={' '}
                  {sweeps.map((sw) => sw.dist).join(' + ')} = {st.activeSeekSoFar} cylinders
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5 text-slate-700 dark:text-slate-300">
                {st.segments
                  .filter((s) => !s.isWrapReturn)
                  .map((s, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                      |{s.to} - {s.from}| = <b>{s.distance}</b>
                    </span>
                  ))}
              </div>
              <div className="text-emerald-700 dark:text-emerald-400 font-bold">
                Total Seek Time ={' '}
                {st.segments
                  .filter((s) => !s.isWrapReturn)
                  .map((s) => s.distance)
                  .join(' + ') || 0}{' '}
                = {st.activeSeekSoFar} cylinders
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ============================================================================
  // MAIN RENDER
  // ============================================================================
  return (
    <div className="space-y-4">
      {renderTopControls()}

      {practiceMode ? (
        renderPracticeMode()
      ) : (
        <div className="space-y-4">
          {/* Trace Stepper + Action Banner */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIdx(0);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  title="Reset"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIdx((s) => Math.max(0, s - 1));
                  }}
                  disabled={clampedIdx === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIdx((s) => Math.min(totalSteps - 1, s + 1));
                  }}
                  disabled={clampedIdx >= totalSteps - 1}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Next <SkipForward className="w-3.5 h-3.5" />
                </button>
                <span className="ml-2 text-xs font-mono font-bold text-slate-500">
                  Step {clampedIdx + 1} / {totalSteps}
                </span>
              </div>

              {/* Explicit [Concurrent / Simultaneous Step] Badge */}
              {currentStep.isConcurrent && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  [Concurrent / Simultaneous Step]
                  {currentStep.concurrentLabels && (
                    <span className="font-mono text-[11px] opacity-90">({currentStep.concurrentLabels.join(' || ')})</span>
                  )}
                </div>
              )}
            </div>

            {/* Step Description Box */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{currentStep.title}</div>
              <div className="text-xs font-mono text-slate-800 dark:text-slate-200 mt-1">{currentStep.action}</div>
            </div>

            {/* Sharp "Sus / Tricky Point" Micro-Callout (2-3 lines max) */}
            {currentStep.susPoint && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold uppercase text-[11px] mr-1.5">Sus / Tricky Point:</span>
                  {currentStep.susPoint}
                </div>
              </div>
            )}
          </div>

          {/* Visual Stage */}
          {renderVisualStage()}

          {/* Compact Jumpable Micro-Step Timeline */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Jump to Micro-Step
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeEngine.steps.map((s, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIdx(idx);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer border transition-colors ${
                    idx === clampedIdx
                      ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                      : s.isConcurrent
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {idx + 1}. {s.title.slice(0, 22)}
                  {s.title.length > 22 ? '…' : ''}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SubPill: React.FC<{ active: boolean; onClick: () => void; label: string }> = ({ active, onClick, label }) => (
  <button
    onClick={onClick}
    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
      active
        ? 'bg-indigo-600 text-white shadow-sm'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
    }`}
  >
    {label}
  </button>
);

const StateBadge: React.FC<{ state: string }> = ({ state }) => {
  const palette: Record<string, string> = {
    Running: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
    Ready: 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-500/40',
    Waiting: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40',
    Terminated: 'bg-slate-500/20 text-slate-600 dark:text-slate-400 border-slate-500/40',
    'Replaced (exec)': 'bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-500/40',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${palette[state] ?? palette.Ready}`}>
      {state}
    </span>
  );
};
