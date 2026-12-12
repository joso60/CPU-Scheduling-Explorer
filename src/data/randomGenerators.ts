import type {
  AddressPreset,
  BankerPreset,
  ContiguousPreset,
  DetectionPreset,
  DiskPreset,
  ForkPreset,
  PageReplacementPreset,
  PCBPreset,
  RAGPreset,
} from './examPresets';
import { traceBanker, traceContiguousAllocation, traceDeadlockDetection } from '../engine/traceEngine';

const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

// ============================================================================
// CH 03: EXAM-LEVEL FORK & PCB GENERATORS
// ============================================================================
export function generateRandomForkPreset(): ForkPreset {
  const variant = randInt(0, 3);
  if (variant === 0) {
    const loopCount = randInt(3, 4);
    const word = pick(['CPCS361', 'KAU', 'OS']);
    return {
      id: `rand_fork_${Date.now()}`,
      title: `Exam Drill: Loop fork() (i=0..${loopCount - 1}) + printf`,
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: {
        codeLines: [
          `for (int i = 0; i < ${loopCount}; i++) {`,
          '  fork();',
          `  printf("${word}\\n");`,
          '}',
        ],
        statements: [{ kind: 'for_fork', line: 2, count: loopCount, bodyPrint: word }],
      },
    };
  }
  if (variant === 1) {
    const op = pick(['and_and', 'or_or'] as const);
    const sym = op === 'and_and' ? '&&' : '||';
    const word = pick(['Exam', 'OS', 'KAU']);
    return {
      id: `rand_fork_${Date.now()}`,
      title: `Exam Trap: Short-Circuit if (fork() ${sym} fork())`,
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: {
        codeLines: [
          `if (fork() ${sym} fork()) {`,
          '  fork();',
          '}',
          `printf("${word}\\n");`,
        ],
        statements: [
          { kind: 'logical_fork', line: 1, op, afterStmts: [{ kind: 'fork', line: 2 }] },
          { kind: 'print', line: 4, text: word },
        ],
      },
    };
  }
  if (variant === 2) {
    const cmd = pick(['execlp("/bin/ls", "ls", NULL)', 'execlp("/bin/date", "date", NULL)']);
    return {
      id: `rand_fork_${Date.now()}`,
      title: 'Exam Trap: fork() + Child exec() Dead Code + Parent wait()',
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: {
        codeLines: [
          'pid_t pid = fork();',
          'if (pid == 0) {',
          `  ${cmd};`,
          '  printf("LINE X\\n");',
          '} else {',
          '  wait(NULL);',
          '  printf("Parent Done\\n");',
          '}',
          'exit(0);',
        ],
        statements: [
          { kind: 'fork', line: 1, assignVar: 'pid' },
          {
            kind: 'if_pid_zero',
            line: 2,
            childStmts: [
              { kind: 'exec', line: 3, cmd },
              { kind: 'print', line: 4, text: 'LINE X (Unreachable)' },
            ],
            parentStmts: [
              { kind: 'wait', line: 6 },
              { kind: 'print', line: 7, text: 'Parent Done' },
            ],
          },
          { kind: 'exit', line: 9 },
        ],
      },
    };
  }
  const seqCount = randInt(3, 4);
  const word = pick(['P', 'OS', 'FCIT']);
  return {
    id: `rand_fork_${Date.now()}`,
    title: `Exam Drill: ${seqCount} Sequential fork() Calls`,
    sourceTag: 'Random — Dr. Asaad Exam Level',
    input: {
      codeLines: [...Array.from({ length: seqCount }, () => 'fork();'), `printf("${word}\\n");`],
      statements: [
        ...Array.from({ length: seqCount }, (_, i) => ({ kind: 'fork' as const, line: i + 1 })),
        { kind: 'print' as const, line: seqCount + 1, text: word },
      ],
    },
  };
}

export function generateRandomPCBPreset(): PCBPreset {
  const dev = pick(['Disk', 'Printer', 'SSD Controller']);
  const pc0 = `0x0${randInt(2, 7)}B0`;
  const pc1 = `0x0${randInt(1, 5)}40`;
  return {
    id: `rand_pcb_${Date.now()}`,
    title: `Exam Drill: PCB Context Switch (${dev} I/O + Timer Interrupt)`,
    sourceTag: 'Random — Dr. Asaad Exam Level',
    initialPCBs: [
      { pid: 'P0', state: 'Running', pc: pc0, registers: `R1=${randInt(4, 25)}, R2=${randInt(2, 18)}`, priorityOrQueue: 'CPU Core 0' },
      { pid: 'P1', state: 'Ready', pc: pc1, registers: `R1=${randInt(1, 9)}, R2=${randInt(0, 9)}`, priorityOrQueue: 'Ready Queue [0]' },
    ],
    events: [
      {
        title: `P0 Issues ${dev} I/O Trap`,
        action: `P0 transitions Running -> Waiting (${dev} Device Queue). Dispatcher saves P0 PC & registers into PCB0.`,
        cpuOwner: 'Dispatcher (Overhead)',
        updates: { pid: 'P0', state: 'Waiting', priorityOrQueue: `Device Queue (${dev})` },
      },
      {
        title: `Reload PCB1 & Concurrent ${dev} DMA`,
        action: `CPU executes P1 concurrently while ${dev} DMA serves P0.`,
        cpuOwner: 'P1',
        ioOwner: `${dev} (P0)`,
        isConcurrent: true,
        updates: { pid: 'P1', state: 'Running', priorityOrQueue: 'CPU Core 0' },
      },
      {
        title: `${dev} Interrupt Completes -> P0 Enters Ready Queue`,
        action: `I/O completion moves P0 Waiting -> Ready (NEVER directly Running!).`,
        cpuOwner: 'P1',
        updates: { pid: 'P0', state: 'Ready', priorityOrQueue: 'Ready Queue [0]' },
        susPoint: 'Exam Trap: I/O completion ALWAYS moves a process from Waiting -> Ready, never directly to Running.',
      },
    ],
  };
}

// ============================================================================
// CH 13–15: EXAM-LEVEL RAG, BANKER'S (4-RES FINAL / 3-RES SLIDE) & DETECTION
// ============================================================================
export function generateRandomRAGPreset(): RAGPreset {
  const modePick = randInt(0, 2);
  if (modePick === 0) {
    return {
      id: `rand_rag_${Date.now()}`,
      title: 'Exam Trap: Multi-Instance Cycle With NO Deadlock',
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: {
        mode: 'rag',
        processes: [
          { id: 'P1', x: 110, y: 115 },
          { id: 'P2', x: 255, y: 40 },
          { id: 'P3', x: 400, y: 115 },
          { id: 'P4', x: 255, y: 195 },
        ],
        resources: [
          { id: 'R1', instances: 2, x: 255, y: 90 },
          { id: 'R2', instances: 2, x: 255, y: 145 },
        ],
        edges: [
          { from: 'P1', to: 'R1', kind: 'request' },
          { from: 'R1', to: 'P2', kind: 'assignment' },
          { from: 'R1', to: 'P3', kind: 'assignment' },
          { from: 'P3', to: 'R2', kind: 'request' },
          { from: 'R2', to: 'P1', kind: 'assignment' },
          { from: 'R2', to: 'P4', kind: 'assignment' },
        ],
        actions: [
          {
            kind: 'inspect',
            title: 'Cycle Present — Check Multi-Instance Reducibility',
            action: 'Cycle P1->R1->P3->R2->P1 exists, yet P2 and P4 hold instances without waiting.',
          },
          {
            kind: 'finish_process',
            process: pick(['P2', 'P4']),
            title: 'Unblocked Process Finishes & Breaks Cycle',
            action: 'Released instance satisfies waiting process -> NO DEADLOCK.',
          },
        ],
      },
    };
  }
  if (modePick === 1) {
    return {
      id: `rand_rag_${Date.now()}`,
      title: 'Exam Drill: Avoidance Claim-Edge Unsafe Request Rejection',
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: {
        mode: 'avoidance',
        processes: [
          { id: 'P1', x: 130, y: 115 },
          { id: 'P2', x: 380, y: 115 },
        ],
        resources: [
          { id: 'R1', instances: 1, x: 255, y: 45 },
          { id: 'R2', instances: 1, x: 255, y: 185 },
        ],
        edges: [
          { from: 'R1', to: 'P1', kind: 'assignment' },
          { from: 'P2', to: 'R1', kind: 'request' },
          { from: 'P1', to: 'R2', kind: 'claim' },
          { from: 'P2', to: 'R2', kind: 'claim' },
        ],
        actions: [
          {
            kind: 'convert_claim_to_assignment',
            process: 'P2',
            resource: 'R2',
            revertIfCycle: true,
            title: 'P2 Requests Free R2 -> Cycle Forms -> UNSAFE (DENIED)',
            action: 'Granting R2 to P2 creates claim-assignment cycle -> OS denies request.',
          },
        ],
      },
    };
  }
  return {
    id: `rand_rag_${Date.now()}`,
    title: 'Exam Drill: Single-Instance RAG -> Deadlock Cycle',
    sourceTag: 'Random — Dr. Asaad Exam Level',
    input: {
      mode: 'rag',
      processes: [
        { id: 'P1', x: 120, y: 115 },
        { id: 'P2', x: 260, y: 115 },
        { id: 'P3', x: 400, y: 115 },
      ],
      resources: [
        { id: 'R1', instances: 1, x: 190, y: 40 },
        { id: 'R2', instances: 1, x: 330, y: 40 },
        { id: 'R3', instances: 1, x: 260, y: 195 },
      ],
      edges: [
        { from: 'R1', to: 'P1', kind: 'assignment' },
        { from: 'R2', to: 'P2', kind: 'assignment' },
        { from: 'R3', to: 'P3', kind: 'assignment' },
        { from: 'P1', to: 'R2', kind: 'request' },
        { from: 'P2', to: 'R3', kind: 'request' },
      ],
      actions: [
        {
          kind: 'add_request',
          process: 'P3',
          resource: 'R1',
          title: 'P3 Requests R1 -> Closed Cycle -> DEADLOCK',
          action: 'Every resource has 1 instance; cycle P1->R2->P2->R3->P3->R1->P1 guarantees DEADLOCK.',
        },
      ],
    },
  };
}

export function generateRandomBankerPreset(): BankerPreset {
  // 60% Final Exam Fall 2025 style (5 processes, 4 resources A B C D); 40% Slide 14 style (3 resources A B C)
  const useFourRes = Math.random() < 0.6;
  const resourceNames = useFourRes ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C'];
  const m = resourceNames.length;
  const processes = ['P0', 'P1', 'P2', 'P3', 'P4'];

  for (let attempt = 0; attempt < 40; attempt++) {
    const allocation = processes.map(() => Array.from({ length: m }, () => randInt(0, 3)));
    const max = allocation.map((row, idx) =>
      row.map((v) => v + (idx === 0 ? randInt(2, 5) : randInt(0, 4)))
    );
    const available = Array.from({ length: m }, () => randInt(1, 3));
    const check = traceBanker({ resourceNames, processes, allocation, max, available });
    const last = check.steps[check.steps.length - 1];
    // Require non-trivial safe sequence where P0 is NOT first (like real Dr. Asaad exams!)
    if (last.isSafe && last.safeSequence[0] !== 'P0') {
      const addReq = Math.random() < 0.55;
      let resourceRequest: BankerPreset['input']['resourceRequest'];
      if (addReq) {
        const pIdx = randInt(0, 4);
        const needRow = max[pIdx].map((mx, j) => mx - allocation[pIdx][j]);
        // Occasionally exceed available slightly to test denial/wait, or valid request
        const reqVec = needRow.map((nv, j) => Math.min(nv, randInt(0, Math.min(2, available[j] + (attempt % 2)))));
        if (reqVec.some((x) => x > 0)) {
          resourceRequest = { processIndex: pIdx, request: reqVec };
        }
      }
      return {
        id: `rand_banker_${Date.now()}`,
        title: resourceRequest
          ? `Exam Banker's (${resourceNames.join('')}) + ${processes[resourceRequest.processIndex]} Req (${resourceRequest.request.join(',')})`
          : `Exam Banker's Safety (${resourceNames.join(' ')}, P0..P4)`,
        sourceTag: useFourRes ? 'Random — Final Exam Style (4 Res)' : 'Random — Slide/Midterm Style (3 Res)',
        input: { resourceNames, processes, allocation, max, available, resourceRequest },
      };
    }
  }

  // Fallback authentic Final Fall 2025 style 4-resource table
  return {
    id: `rand_banker_${Date.now()}`,
    title: "Exam Banker's Safety (A B C D — Final Style)",
    sourceTag: 'Random — Final Exam Style (4 Res)',
    input: {
      resourceNames: ['A', 'B', 'C', 'D'],
      processes,
      allocation: [
        [0, 0, 1, 2],
        [1, 0, 0, 0],
        [1, 3, 5, 4],
        [0, 6, 3, 2],
        [0, 0, 1, 4],
      ],
      max: [
        [0, 0, 1, 2],
        [1, 7, 5, 0],
        [2, 3, 5, 6],
        [0, 6, 5, 2],
        [0, 6, 5, 6],
      ],
      available: [1, 5, 2, 0],
    },
  };
}

export function generateRandomDetectionPreset(): DetectionPreset {
  const processes = ['A0', 'A1', 'A2', 'A3', 'A4'];
  const resourceNames = ['A', 'B', 'C'];
  const wantDeadlock = Math.random() < 0.55;

  for (let attempt = 0; attempt < 35; attempt++) {
    const allocation = processes.map(() => [randInt(0, 2), randInt(0, 2), randInt(0, 2)]);
    const zeroIdx = randInt(0, 4);
    const request = processes.map((_, i) =>
      i === zeroIdx ? [0, 0, 0] : [randInt(0, 2), randInt(0, 2), randInt(0, 2)]
    );
    const available = [randInt(0, 1), randInt(0, 2), randInt(0, 1)];
    const res = traceDeadlockDetection({ resourceNames, processes, allocation, request, available });
    const last = res.steps[res.steps.length - 1];
    // For deadlock exams, prefer partial deadlock (1-3 finish, 2-4 deadlocked — Final Fall 2023 Q3 style!)
    if (wantDeadlock && last.isDeadlocked && last.executionOrder.length >= 1 && last.deadlockedProcesses.length >= 2) {
      return {
        id: `rand_detect_${Date.now()}`,
        title: 'Exam Detection: Partial Deadlock Check (A0..A4)',
        sourceTag: 'Random — Final Exam Style',
        input: { resourceNames, processes, allocation, request, available },
      };
    }
    if (!wantDeadlock && !last.isDeadlocked && last.executionOrder[0] !== 'A0') {
      return {
        id: `rand_detect_${Date.now()}`,
        title: 'Exam Detection: Safe Reduction Order (A0..A4)',
        sourceTag: 'Random — Final Exam Style',
        input: { resourceNames, processes, allocation, request, available },
      };
    }
  }
  return {
    id: `rand_detect_${Date.now()}`,
    title: 'Exam Detection Drill (A0..A4)',
    sourceTag: 'Random — Final Exam Style',
    input: {
      resourceNames,
      processes,
      allocation: [[0, 1, 0], [2, 0, 0], [3, 0, 3], [2, 1, 1], [0, 0, 2]],
      request: [[0, 0, 0], [2, 0, 2], [0, 0, 1], [1, 0, 0], [0, 0, 2]],
      available: [0, 0, 0],
    },
  };
}

// ============================================================================
// CH 16–18: EXAM-LEVEL MEMORY, ADDRESS TRANSLATION & PAGE REPLACEMENT
// ============================================================================
export function generateRandomContiguousPreset(): ContiguousPreset {
  const mode = pick(['fixed', 'variable'] as const);
  for (let attempt = 0; attempt < 25; attempt++) {
    const freeSizes = [randInt(1, 3) * 50, randInt(3, 6) * 50, randInt(6, 12) * 50, randInt(2, 5) * 50, randInt(4, 10) * 50];
    const initialBlocks =
      mode === 'fixed'
        ? [
            { id: 'os', size: 100, kind: 'occupied_os' as const, label: 'OS (100)' },
            { id: 'b0', size: freeSizes[0], kind: 'free' as const, label: `Free ${freeSizes[0]}` },
            { id: 'b1', size: freeSizes[1], kind: 'free' as const, label: `Free ${freeSizes[1]}` },
            { id: 'busy1', size: 180, kind: 'occupied_busy' as const, label: 'Busy (180)' },
            { id: 'b2', size: freeSizes[2], kind: 'free' as const, label: `Free ${freeSizes[2]}` },
            { id: 'b3', size: freeSizes[3], kind: 'free' as const, label: `Free ${freeSizes[3]}` },
            { id: 'busy2', size: 120, kind: 'occupied_busy' as const, label: 'Busy (120)' },
            { id: 'b4', size: freeSizes[4], kind: 'free' as const, label: `Free ${freeSizes[4]}` },
          ]
        : [
            { id: 'os', size: 250, kind: 'occupied_os' as const, label: 'OS (250)' },
            { id: 'h1', size: freeSizes[1], kind: 'free' as const, label: `Hole (${freeSizes[1]})` },
            { id: 'busy1', size: 350, kind: 'occupied_busy' as const, label: 'Busy (350)' },
            { id: 'h2', size: freeSizes[2], kind: 'free' as const, label: `Hole (${freeSizes[2]})` },
            { id: 'busy2', size: 300, kind: 'occupied_busy' as const, label: 'Busy (300)' },
            { id: 'h3', size: freeSizes[4], kind: 'free' as const, label: `Hole (${freeSizes[4]})` },
          ];

    const requests = [
      { pid: 'P1', size: randInt(4, 9) * 45 },
      { pid: 'P2', size: randInt(1, 4) * 35 },
      { pid: 'P3', size: randInt(3, 8) * 40 },
      { pid: 'P4', size: randInt(2, 7) * 50 },
      { pid: 'P5', size: randInt(5, 10) * 45 },
    ];
    // Verify at least one strategy triggers E.F or differing allocations (Final Exam Fall 2023/2025 style!)
    const ff = traceContiguousAllocation({ mode, strategy: 'first_fit', initialBlocks, requests }).steps.at(-1)!;
    const bf = traceContiguousAllocation({ mode, strategy: 'best_fit', initialBlocks, requests }).steps.at(-1)!;
    if (ff.externalFrag > 0 || bf.externalFrag > 0 || ff.totalInternalFrag !== bf.totalInternalFrag) {
      return {
        id: `rand_contig_${Date.now()}`,
        title: `Exam ${mode === 'fixed' ? 'Fixed' : 'Variable'} Partitions (Check I.F & E.F Trap)`,
        sourceTag: 'Random — Final Exam Style',
        input: { mode, strategy: 'first_fit', initialBlocks, requests },
      };
    }
  }
  return {
    id: `rand_contig_${Date.now()}`,
    title: 'Exam Fixed Partitions (I.F & E.F Drill)',
    sourceTag: 'Random — Final Exam Style',
    input: {
      mode: 'fixed',
      strategy: 'first_fit',
      initialBlocks: [
        { id: 'b0', size: 300, kind: 'free', label: 'Free 300' },
        { id: 'b1', size: 600, kind: 'free', label: 'Free 600' },
        { id: 'b2', size: 350, kind: 'free', label: 'Free 350' },
        { id: 'b3', size: 200, kind: 'free', label: 'Free 200' },
        { id: 'b4', size: 750, kind: 'free', label: 'Free 750' },
      ],
      requests: [
        { pid: 'P1', size: 212 },
        { pid: 'P2', size: 417 },
        { pid: 'P3', size: 112 },
        { pid: 'P4', size: 426 },
      ],
    },
  };
}

export function generateRandomAddressPreset(): AddressPreset {
  const mode = pick(['paging_decimal', 'paging_binary', 'segmentation'] as const);
  if (mode === 'paging_decimal') {
    const pageSize = pick([1024, 4096]);
    const pageTable: Record<number, { frame: number | null; valid?: boolean }> = {};
    const tlb: Record<number, number> = {};
    const logicalAddresses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const p = randInt(2, 45);
      const d = randInt(15, pageSize - 15);
      logicalAddresses.push(p * pageSize + d);
      if (i === 4) {
        pageTable[p] = { frame: null, valid: false }; // Guaranteed invalid page trap!
      } else {
        const f = randInt(1, 30);
        pageTable[p] = { frame: f, valid: true };
        if (i < 2) tlb[p] = f;
      }
    }
    return {
      id: `rand_addr_${Date.now()}`,
      title: `Exam Paging Translation (${pageSize / 1024}KB Pages + TLB + Invalid Trap)`,
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: { mode: 'paging_decimal', pageSize, logicalAddresses, pageTable, tlb },
    };
  }
  if (mode === 'paging_binary') {
    const logicalBinaries = Array.from({ length: 4 }, () => randInt(1, 15).toString(2).padStart(8, '0'));
    return {
      id: `rand_addr_${Date.now()}`,
      title: 'Exam Binary Bit-Splitting (m=8, n=2, Page Size=4)',
      sourceTag: 'Random — Dr. Asaad Exam Level',
      input: {
        mode: 'paging_binary',
        mBits: 8,
        nBits: 2,
        logicalBinaries,
        pageTable: {
          '0': { frameBinary: '000101', valid: true },
          '1': { frameBinary: '000110', valid: true },
          '2': { frameBinary: '000011', valid: true },
          '3': { frameBinary: '000001', valid: true },
        },
      },
    };
  }
  const segTable: Record<number, { base: number; limit: number }> = {
    0: { base: randInt(12, 22) * 100, limit: randInt(4, 9) * 100 },
    1: { base: randInt(32, 46) * 100, limit: randInt(3, 6) * 100 },
    2: { base: randInt(52, 66) * 100, limit: randInt(3, 7) * 100 },
    3: { base: randInt(72, 86) * 100, limit: randInt(4, 8) * 100 },
  };
  const requests = [
    { seg: 0, offset: randInt(50, segTable[0].limit - 50) },
    { seg: 1, offset: segTable[1].limit }, // Exact d == limit exam trap!
    { seg: 2, offset: segTable[2].limit + randInt(40, 180) }, // Overflow trap!
    { seg: 3, offset: randInt(30, segTable[3].limit - 30) },
  ];
  return {
    id: `rand_addr_${Date.now()}`,
    title: 'Exam Segmentation <s, d> (Includes d == Limit Trap)',
    sourceTag: 'Random — Dr. Asaad Exam Level',
    input: { mode: 'segmentation', segmentTable: segTable, requests },
  };
}

export function generateRandomPagePreset(): PageReplacementPreset {
  // Mirrors Final Fall 2023 Q5 (20 refs, 4 frames or 3 frames, deliberate repeats & frequency ties)
  const frameCount = pick([3, 4]);
  const len = 20;
  const referenceString: number[] = [];
  const core = [randInt(1, 3), randInt(4, 6), randInt(0, 2), randInt(5, 7)];
  for (let i = 0; i < len; i++) {
    let candidate: number;
    if (i < frameCount) {
      // Fill initial frames with distinct pages like exam strings
      candidate = core[i % core.length];
    } else if (i % 5 === 0) {
      // Inject a cold page to force eviction
      candidate = randInt(0, 7);
    } else {
      // Repeat resident/core pages to create FIFO repeat underlines, LRU refreshes, and LFU/MFU ties
      candidate = Math.random() < 0.72 ? pick(core) : randInt(0, 7);
    }
    if (referenceString.length > 0 && referenceString[referenceString.length - 1] === candidate) {
      candidate = (candidate + randInt(1, 3)) % 8;
    }
    referenceString.push(candidate);
  }
  return {
    id: `rand_page_${Date.now()}`,
    title: `Exam Reference String (20 Refs, ${frameCount} Frames — Final Style)`,
    sourceTag: 'Random — Final Exam Style',
    input: { algorithm: 'LRU', frameCount, referenceString },
  };
}

// ============================================================================
// CH 19: EXAM-LEVEL DISK SCHEDULING (5000-CYLINDER REVIEW / 200-CYLINDER SLIDE)
// ============================================================================
export function generateRandomDiskPreset(): DiskPreset {
  // 65% Final/Review Exam style (0..4999, prevHead -> head trap, 9 unique requests with opposite-side trap)
  const useExamDisk = Math.random() < 0.65;
  if (useExamDisk) {
    const maxCylinder = 4999;
    const head = randInt(150, 1200);
    const movingUp = Math.random() < 0.65;
    const prevHead = movingUp ? head - randInt(15, 45) : head + randInt(15, 45);
    const set = new Set<number>();
    // Include one very close cylinder on the OPPOSITE side of head (classic SSTF vs SCAN/C-LOOK exam trap!)
    const oppositeTrap = movingUp ? Math.max(20, head - randInt(8, 25)) : Math.min(4900, head + randInt(8, 25));
    set.add(oppositeTrap);
    // Include 2 requests below head and 6 requests spread above head (or vice versa)
    while (set.size < 9) {
      const c = set.size < 3 ? randInt(30, Math.max(60, head - 30)) : randInt(head + 40, 4600);
      if (c !== head) set.add(c);
    }
    const queue = Array.from(set).sort(() => Math.random() - 0.5);
    return {
      id: `rand_disk_${Date.now()}`,
      title: `Exam Disk (0..4999, Prev=${prevHead} → Head=${head}, 9 Reqs)`,
      sourceTag: 'Random — Final/Review Exam Style',
      input: { algorithm: 'CLOOK', maxCylinder, head, prevHead, queue },
    };
  }

  const maxCylinder = 199;
  const head = randInt(40, 140);
  const prevHead = Math.random() < 0.5 ? head - randInt(8, 20) : head + randInt(8, 20);
  const set = new Set<number>();
  while (set.size < 8) {
    const c = randInt(10, 190);
    if (c !== head) set.add(c);
  }
  const queue = Array.from(set);
  return {
    id: `rand_disk_${Date.now()}`,
    title: `Slide Disk Queue (0..199, Prev=${prevHead} → Head=${head})`,
    sourceTag: 'Random — Slide Style',
    input: { algorithm: 'FCFS', maxCylinder, head, prevHead, queue },
  };
}
