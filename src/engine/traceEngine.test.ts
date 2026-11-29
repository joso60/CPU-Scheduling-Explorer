import { describe, expect, it } from 'vitest';
import {
  CH03_FORK_PRESETS,
  CH13_15_BANKER_PRESETS,
  CH13_15_DETECTION_PRESETS,
  CH13_15_RAG_PRESETS,
  CH16_CONTIGUOUS_PRESETS,
  CH17_ADDRESS_PRESETS,
  CH18_PAGE_PRESETS,
  CH19_DISK_PRESETS,
} from '../data/examPresets';
import {
  traceAddressTranslation,
  traceBanker,
  traceContiguousAllocation,
  traceDeadlockDetection,
  traceDiskScheduling,
  traceForkTree,
  tracePageReplacement,
  traceRAG,
} from './traceEngine';
import { schedule } from './scheduler';
import { simulateSyncScenario } from './syncEngine';

describe('CPCS 361 Multi-Chapter Trace Engine Verification', () => {
  it('Ch 03: verifies fork loop 3 gives 8 processes (7 children) and 14 prints', () => {
    const loopPreset = CH03_FORK_PRESETS.find((p) => p.id === 'fork_loop_3')!;
    const res = traceForkTree(loopPreset.input);
    const last = res.steps[res.steps.length - 1];
    expect(last.totalProcesses).toBe(8);
    expect(last.childProcesses).toBe(7);
    expect(last.totalOutputs).toBe(14);
  });

  it('Ch 04-08: verifies MLQ & MLFQ scheduling produces valid completion & response metrics', () => {
    const procs = [
      { pid: 'P1', arrival: 0, burst: 5, priority: 1 },
      { pid: 'P2', arrival: 1, burst: 4, priority: 3 },
      { pid: 'P3', arrival: 2, burst: 3, priority: 2 },
    ];
    const mlq = schedule(procs, 'MLQ', { quantum: 2, priorityMode: 'LOW_IS_HIGH' });
    expect(mlq.results.every((r) => r.completion > 0 && r.response >= 0)).toBe(true);
    const mlfq = schedule(procs, 'MLFQ', { quantum: 2 });
    expect(mlfq.results.every((r) => r.completion > 0)).toBe(true);
  });

  it('Ch 09-12: verifies compare_and_swap & Mutex acquire/release traces and concurrent steps', () => {
    const casSteps = simulateSyncScenario('preset_hardware_compare_and_swap');
    expect(casSteps.some((s) => s.isConcurrentInterleaving)).toBe(true);
    expect(casSteps[casSteps.length - 1].processesInCritical).toEqual(['P1']);

    const mutexSteps = simulateSyncScenario('preset_mutex_lock_acquire_release');
    expect(mutexSteps[mutexSteps.length - 1].sharedVariables.available).toBe(false);
  });

  it('Ch 13-15: verifies RAG Cycle-with-NO-Deadlock trap & Banker <P1,P3,P4,P0,P2>', () => {
    const cycleNoDead = CH13_15_RAG_PRESETS.find((p) => p.id === 'rag_cycle_no_deadlock')!;
    const rag = traceRAG(cycleNoDead.input);
    expect(rag.steps[rag.steps.length - 1].verdict).toBe('NO_DEADLOCK');

    const bankerEx1 = CH13_15_BANKER_PRESETS.find((p) => p.id === 'banker_slide14_ex01')!;
    const bRes = traceBanker(bankerEx1.input);
    const bLast = bRes.steps[bRes.steps.length - 1];
    expect(bLast.isSafe).toBe(true);
    expect(bLast.safeSequence).toEqual(['P1', 'P3', 'P4', 'P0', 'P2']);

    const bankerDeny = CH13_15_BANKER_PRESETS.find((p) => p.id === 'banker_slide14_exer2')!;
    const dRes = traceBanker(bankerDeny.input);
    expect(dRes.steps[dRes.steps.length - 1].requestGranted).toBe(false);

    const detSafe = CH13_15_DETECTION_PRESETS[0];
    const detRes = traceDeadlockDetection(detSafe.input);
    expect(detRes.steps[detRes.steps.length - 1].isDeadlocked).toBe(false);
  });

  it('Ch 16-18: verifies Slide 16 Fixed FF/BF/WF I.F & E.F and Slide 18 Page Fault counts', () => {
    const fixed = CH16_CONTIGUOUS_PRESETS[0].input;
    const ff = traceContiguousAllocation({ ...fixed, strategy: 'first_fit' }).steps.at(-1)!;
    const bf = traceContiguousAllocation({ ...fixed, strategy: 'best_fit' }).steps.at(-1)!;
    const wf = traceContiguousAllocation({ ...fixed, strategy: 'worst_fit' }).steps.at(-1)!;
    expect(ff.totalInternalFrag).toBe(827);
    expect(ff.externalFrag).toBe(0);
    expect(bf.totalInternalFrag).toBe(502);
    expect(bf.externalFrag).toBe(650);
    expect(wf.totalInternalFrag).toBe(885);
    expect(wf.externalFrag).toBe(625);

    const seg = CH17_ADDRESS_PRESETS.find((p) => p.id === 'addr_slide17_segmentation')!;
    const segTrace = traceAddressTranslation(seg.input);
    expect(segTrace.steps[0].physicalAddress).toBe('1830');
    expect(segTrace.steps[2].isTrap).toBe(true); // <2, 500> >= limit 400

    const classicRef = CH18_PAGE_PRESETS[0].input.referenceString;
    expect(tracePageReplacement({ algorithm: 'FIFO', frameCount: 3, referenceString: classicRef }).totalFaults).toBe(15);
    expect(tracePageReplacement({ algorithm: 'Optimal', frameCount: 3, referenceString: classicRef }).totalFaults).toBe(9);
    expect(tracePageReplacement({ algorithm: 'LRU', frameCount: 3, referenceString: classicRef }).totalFaults).toBe(12);

    const countRef = CH18_PAGE_PRESETS[1].input.referenceString;
    expect(tracePageReplacement({ algorithm: 'LFU', frameCount: 3, referenceString: countRef }).totalFaults).toBe(12);
  });

  it('Ch 19: verifies Slide 19 Review Question (0..4999, prev=125 -> head=143)', () => {
    const rev = CH19_DISK_PRESETS[1].input;
    expect(traceDiskScheduling({ ...rev, algorithm: 'FCFS' }).activeSeek).toBe(7037);
    expect(traceDiskScheduling({ ...rev, algorithm: 'SSTF' }).activeSeek).toBe(1745);
    expect(traceDiskScheduling({ ...rev, algorithm: 'CLOOK' }).activeSeek).toBe(1675);
    expect(traceDiskScheduling({ ...rev, algorithm: 'SCAN' }).activeSeek).toBe(9769);
  });
});
