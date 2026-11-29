import type {
  AddressTranslationInput,
  BankerInput,
  ContiguousInput,
  DetectionInput,
  DiskInput,
  ForkProgramInput,
  PageReplacementInput,
  PCBEventInput,
  PCBRecord,
  RAGInput,
} from '../engine/traceEngine';

// ============================================================================
// CHAPTER 03: PROCESSES & THREADS PRESETS
// ============================================================================

export interface ForkPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: ForkProgramInput;
}

export const CH03_FORK_PRESETS: ForkPreset[] = [
  {
    id: 'fork_exec_wait_slide',
    title: 'fork() + Child exec() + Parent wait()',
    sourceTag: 'Slide 03 (p.37)',
    input: {
      codeLines: [
        'pid_t pid = fork();',
        'if (pid == 0) {',
        '  execlp("/bin/ls", "ls", NULL);',
        '  printf("LINE J: Never prints!\\n");',
        '} else {',
        '  wait(NULL);',
        '  printf("Child Complete\\n");',
        '}',
        'exit(0);',
      ],
      statements: [
        { kind: 'fork', line: 1, assignVar: 'pid' },
        {
          kind: 'if_pid_zero',
          line: 2,
          childStmts: [
            { kind: 'exec', line: 3, cmd: 'execlp("/bin/ls", "ls", NULL)' },
            { kind: 'print', line: 4, text: 'LINE J (Dead Code)' },
          ],
          parentStmts: [
            { kind: 'wait', line: 6, susPoint: 'Parent blocks in Waiting queue until Child terminates, guaranteeing synchronization.' },
            { kind: 'print', line: 7, text: 'Child Complete' },
          ],
        },
        { kind: 'exit', line: 9 },
      ],
    },
  },
  {
    id: 'fork_loop_3',
    title: 'Loop fork(): for(i=0; i<3; i++)',
    sourceTag: 'CPCS 361 Classic Exam',
    input: {
      codeLines: [
        'for (int i = 0; i < 3; i++) {',
        '  fork();',
        '  printf("Hi\\n");',
        '}',
      ],
      statements: [
        {
          kind: 'for_fork',
          line: 2,
          count: 3,
          bodyPrint: 'Hi',
          susPoint: 'n=3 forks in loop -> 2^3 = 8 total processes (7 children), and sum(2^1 + 2^2 + 2^3) = 14 prints!',
        },
      ],
    },
  },
  {
    id: 'fork_short_circuit_and',
    title: 'Short-Circuit Trap: if (fork() && fork())',
    sourceTag: 'CPCS 361 Exam Trap',
    input: {
      codeLines: [
        'if (fork() && fork()) {',
        '  fork();',
        '}',
        'printf("OS\\n");',
      ],
      statements: [
        {
          kind: 'logical_fork',
          line: 1,
          op: 'and_and',
          afterStmts: [{ kind: 'fork', line: 2, note: 'Only original Parent reaches inside the if-block (both forks returned > 0)!' }],
        },
        { kind: 'print', line: 4, text: 'OS' },
      ],
    },
  },
  {
    id: 'fork_sequential_3',
    title: '3 Sequential fork() Calls',
    sourceTag: 'CPCS 361 Formula Drill',
    input: {
      codeLines: [
        'fork();',
        'fork();',
        'fork();',
        'printf("KAU\\n");',
      ],
      statements: [
        { kind: 'fork', line: 1 },
        { kind: 'fork', line: 2 },
        { kind: 'fork', line: 3, susPoint: 'After 3 unbranched fork() calls: 2^3 = 8 total processes (7 newly created children).' },
        { kind: 'print', line: 4, text: 'KAU' },
      ],
    },
  },
];

export interface PCBPreset {
  id: string;
  title: string;
  sourceTag: string;
  initialPCBs: PCBRecord[];
  events: PCBEventInput[];
}

export const CH03_PCB_PRESETS: PCBPreset[] = [
  {
    id: 'pcb_p0_p1_io',
    title: 'Context Switch: P0 -> PCB0 Save -> PCB1 Reload -> Concurrent I/O',
    sourceTag: 'Slide 03 (p.15)',
    initialPCBs: [
      { pid: 'P0', state: 'Running', pc: '0x04A0', registers: 'R1=12, R2=9', priorityOrQueue: 'CPU Core 0' },
      { pid: 'P1', state: 'Ready', pc: '0x0100', registers: 'R1=0, R2=4', priorityOrQueue: 'Ready Queue [0]' },
    ],
    events: [
      {
        title: 'P0 Issues Disk Read (System Call)',
        action: 'P0 transitions Running -> Waiting (I/O Wait). Dispatcher saves P0 hardware state into PCB0.',
        cpuOwner: 'Dispatcher (Context Switch Overhead)',
        updates: { pid: 'P0', state: 'Waiting', pc: '0x04A4', priorityOrQueue: 'Device Queue (Disk)' },
        susPoint: 'CPU performs NO useful user work during context-switch save/load overhead.',
        predictionPrompt: {
          question: 'Which process state does P0 enter while waiting for Disk I/O?',
          expected: 'Waiting',
          accept: ['blocked', 'wait'],
        },
      },
      {
        title: 'Reload PCB1 & Concurrent Execution',
        action: 'Dispatcher restores P1 registers & PC (0x0100) -> P1 is Running while Disk DMA services P0 simultaneously!',
        cpuOwner: 'P1',
        ioOwner: 'Disk Controller (P0)',
        isConcurrent: true,
        updates: { pid: 'P1', state: 'Running', pc: '0x0108', registers: 'R1=7, R2=4', priorityOrQueue: 'CPU Core 0' },
        predictionPrompt: {
          question: 'Can CPU run P1 concurrently while I/O controller transfers data for P0? (YES/NO)',
          expected: 'YES',
        },
      },
      {
        title: 'I/O Interrupt Arrives -> P0 Returns to Ready Queue',
        action: 'Disk finishes transfer for P0 -> Interrupt fires -> P0 moves Waiting -> Ready (does NOT jump directly to Running!).',
        cpuOwner: 'P1',
        updates: { pid: 'P0', state: 'Ready', priorityOrQueue: 'Ready Queue [0]' },
        susPoint: 'State Diagram Trap: I/O Completion NEVER moves a process directly from Waiting -> Running; it always enters Ready!',
        predictionPrompt: {
          question: 'After I/O completes for P0, which state does P0 transition into?',
          expected: 'Ready',
        },
      },
      {
        title: 'Timer Quantum Expires -> Switch Back to P0',
        action: 'Save P1 state into PCB1 (Running -> Ready), reload PCB0 -> P0 resumes at PC=0x04A4.',
        cpuOwner: 'P0',
        updates: { pid: 'P1', state: 'Ready', pc: '0x0120', priorityOrQueue: 'Ready Queue [0]' },
        secondaryUpdate: { pid: 'P0', state: 'Running', priorityOrQueue: 'CPU Core 0' },
      },
    ],
  },
];

// ============================================================================
// CHAPTERS 13–15: DEADLOCKS PRESETS
// ============================================================================

export interface RAGPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: RAGInput;
}

export const CH13_15_RAG_PRESETS: RAGPreset[] = [
  {
    id: 'rag_deadlock_p3_r2',
    title: 'Multi-Resource RAG: P3 Requests R2 (Deadlock)',
    sourceTag: 'Slide 13 (pp.44–65)',
    input: {
      mode: 'rag',
      processes: [
        { id: 'P1', x: 110, y: 115 },
        { id: 'P2', x: 260, y: 115 },
        { id: 'P3', x: 410, y: 115 },
      ],
      resources: [
        { id: 'R1', instances: 1, x: 110, y: 35 },
        { id: 'R2', instances: 2, x: 260, y: 200 },
        { id: 'R3', instances: 1, x: 260, y: 35 },
        { id: 'R4', instances: 3, x: 410, y: 200 },
      ],
      edges: [
        { from: 'R1', to: 'P2', kind: 'assignment' },
        { from: 'R2', to: 'P1', kind: 'assignment' },
        { from: 'R2', to: 'P2', kind: 'assignment' },
        { from: 'R3', to: 'P3', kind: 'assignment' },
        { from: 'P1', to: 'R1', kind: 'request' },
        { from: 'P2', to: 'R3', kind: 'request' },
      ],
      actions: [
        {
          kind: 'inspect',
          title: 'Before P3 Requests R2: No Cycle -> Safe',
          action: 'P3 holds R3 (no outgoing request), so P3 can finish, release R3 to P2, which releases R1 & R2 to P1.',
          susPoint: 'Notice: R2 has 2 instances (dots), both currently held by P1 and P2.',
        },
        {
          kind: 'add_request',
          process: 'P3',
          resource: 'R2',
          title: 'P3 Requests R2 -> 2 Overlapping Cycles Form!',
          action: 'Adding P3 -> R2 creates Cycles (P1->R1->P2->R3->P3->R2->P1 and P2->R3->P3->R2->P2) with NO free instance.',
          susPoint: 'Now EVERY process P1, P2, P3 sits inside a blocked wait cycle -> TRUE DEADLOCK!',
          predictionPrompt: {
            question: 'Does the graph now have a DEADLOCK or NO_DEADLOCK?',
            expected: 'DEADLOCK',
          },
        },
      ],
    },
  },
  {
    id: 'rag_cycle_no_deadlock',
    title: 'Trap: Cycle With NO Deadlock (Multi-Instance)',
    sourceTag: 'Slide 13 (pp.66–70)',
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
          title: 'Cycle Detected: P1 -> R1 -> P3 -> R2 -> P1',
          action: 'A directed cycle clearly exists, YET P2 (holds R1) and P4 (holds R2) have NO outgoing requests!',
          susPoint: 'Top Exam Trap: Cycle in a multi-instance RAG is NECESSARY but NOT SUFFICIENT for Deadlock!',
        },
        {
          kind: 'finish_process',
          process: 'P4',
          title: 'Reduce P4 -> Releases R2 Instance',
          action: 'P4 finishes and frees one R2 instance -> allocated to P3 -> breaks the cycle!',
          predictionPrompt: {
            question: 'After P4 releases R2, is there a DEADLOCK or NO_DEADLOCK?',
            expected: 'NO_DEADLOCK',
            accept: ['no deadlock', 'no'],
          },
        },
      ],
    },
  },
  {
    id: 'avoidance_claim_edges',
    title: 'RAG Avoidance: Claim Edge (P --> R) Unsafe vs Safe',
    sourceTag: 'Slide 14 (pp.20–49)',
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
          title: 'Test Request: P2 Requests Free R2 -> UNSAFE!',
          action: 'If R2 is granted to P2 (R2 -> P2), cycle P1 --> R2 -> P2 -> R1 -> P1 forms! Request DENIED.',
          susPoint: 'Avoidance stops BEFORE an actual deadlock: even though R2 is free, granting it puts the system in an UNSAFE state.',
          predictionPrompt: {
            question: 'Should OS grant R2 to P2 right now? (GRANT / DENY)',
            expected: 'DENY',
            accept: ['unsafe', 'no', 'unsafe_denied'],
          },
        },
        {
          kind: 'convert_claim_to_assignment',
          process: 'P1',
          resource: 'R2',
          revertIfCycle: true,
          title: 'Test Request: P1 Requests R2 -> SAFE & GRANTED',
          action: 'Assigning R2 -> P1 creates NO cycle (P1 holds both R1 and R2, finishes, then releases both for P2).',
        },
      ],
    },
  },
];

export interface BankerPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: BankerInput;
}

export const CH13_15_BANKER_PRESETS: BankerPreset[] = [
  {
    id: 'banker_slide14_ex01',
    title: 'Example 01: Safety Sequence (P0..P4, A B C)',
    sourceTag: 'Slide 14 (pp.78–104)',
    input: {
      resourceNames: ['A', 'B', 'C'],
      processes: ['P0', 'P1', 'P2', 'P3', 'P4'],
      allocation: [
        [0, 1, 0],
        [2, 0, 0],
        [3, 0, 2],
        [2, 1, 1],
        [0, 0, 2],
      ],
      max: [
        [7, 5, 3],
        [3, 2, 2],
        [9, 0, 2],
        [2, 2, 2],
        [4, 3, 3],
      ],
      available: [3, 3, 2],
    },
  },
  {
    id: 'banker_slide14_ex02',
    title: 'Example 02: P1 Requests (1, 0, 2) -> Granted',
    sourceTag: 'Slide 14 (pp.105–123)',
    input: {
      resourceNames: ['A', 'B', 'C'],
      processes: ['P0', 'P1', 'P2', 'P3', 'P4'],
      allocation: [
        [0, 1, 0],
        [2, 0, 0],
        [3, 0, 2],
        [2, 1, 1],
        [0, 0, 2],
      ],
      max: [
        [7, 5, 3],
        [3, 2, 2],
        [9, 0, 2],
        [2, 2, 2],
        [4, 3, 3],
      ],
      available: [3, 3, 2],
      resourceRequest: { processIndex: 1, request: [1, 0, 2] },
    },
  },
  {
    id: 'banker_slide14_exer1',
    title: 'Exercise 01: P4 Requests (3, 3, 0) -> Fail Available',
    sourceTag: 'Slide 14 (p.126)',
    input: {
      resourceNames: ['A', 'B', 'C'],
      processes: ['P0', 'P1', 'P2', 'P3', 'P4'],
      allocation: [
        [0, 1, 0],
        [3, 0, 2],
        [3, 0, 2],
        [2, 1, 1],
        [0, 0, 2],
      ],
      max: [
        [7, 5, 3],
        [3, 2, 2],
        [9, 0, 2],
        [2, 2, 2],
        [4, 3, 3],
      ],
      available: [2, 3, 0],
      resourceRequest: { processIndex: 4, request: [3, 3, 0] },
    },
  },
  {
    id: 'banker_slide14_exer2',
    title: 'Exercise 02: P0 Requests (0, 2, 0) -> Unsafe Trap!',
    sourceTag: 'Slide 14 (p.127)',
    input: {
      resourceNames: ['A', 'B', 'C'],
      processes: ['P0', 'P1', 'P2', 'P3', 'P4'],
      allocation: [
        [0, 1, 0],
        [3, 0, 2],
        [3, 0, 2],
        [2, 1, 1],
        [0, 0, 2],
      ],
      max: [
        [7, 5, 3],
        [3, 2, 2],
        [9, 0, 2],
        [2, 2, 2],
        [4, 3, 3],
      ],
      available: [2, 3, 0],
      resourceRequest: { processIndex: 0, request: [0, 2, 0] },
    },
  },
];

export interface DetectionPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: DetectionInput;
}

export const CH13_15_DETECTION_PRESETS: DetectionPreset[] = [
  {
    id: 'detect_slide15_ex01',
    title: 'Detection Example 01 (Available = [0,0,0] -> Safe)',
    sourceTag: 'Slide 15 (pp.17–29)',
    input: {
      resourceNames: ['A', 'B', 'C'],
      processes: ['P0', 'P1', 'P2', 'P3', 'P4'],
      allocation: [
        [0, 1, 0],
        [2, 0, 0],
        [3, 0, 3],
        [2, 1, 1],
        [0, 0, 2],
      ],
      request: [
        [0, 0, 0],
        [2, 0, 2],
        [0, 0, 0],
        [1, 0, 0],
        [0, 0, 2],
      ],
      available: [0, 0, 0],
    },
  },
  {
    id: 'detect_slide15_exer01',
    title: 'Detection Exercise 01 (P2 Request = [0,0,1] -> Deadlock)',
    sourceTag: 'Slide 15 (p.30)',
    input: {
      resourceNames: ['A', 'B', 'C'],
      processes: ['P0', 'P1', 'P2', 'P3', 'P4'],
      allocation: [
        [0, 1, 0],
        [2, 0, 0],
        [3, 0, 3],
        [2, 1, 1],
        [0, 0, 2],
      ],
      request: [
        [0, 0, 0],
        [2, 0, 2],
        [0, 0, 1],
        [1, 0, 0],
        [0, 0, 2],
      ],
      available: [0, 0, 0],
    },
  },
];

// ============================================================================
// CHAPTERS 16–18: MEMORY & VIRTUAL MEMORY PRESETS
// ============================================================================

export interface ContiguousPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: ContiguousInput;
}

export const CH16_CONTIGUOUS_PRESETS: ContiguousPreset[] = [
  {
    id: 'contig_slide16_fixed',
    title: 'Fixed Partitions [300, 600, 350, 200, 750, 125]',
    sourceTag: 'Slide 16 (pp.32–34)',
    input: {
      mode: 'fixed',
      strategy: 'first_fit',
      initialBlocks: [
        { id: 'b0', size: 300, kind: 'free', label: 'Partition 300' },
        { id: 'b1', size: 600, kind: 'free', label: 'Partition 600' },
        { id: 'b2', size: 350, kind: 'free', label: 'Partition 350' },
        { id: 'b3', size: 200, kind: 'free', label: 'Partition 200' },
        { id: 'b4', size: 750, kind: 'free', label: 'Partition 750' },
        { id: 'b5', size: 125, kind: 'free', label: 'Partition 125' },
      ],
      requests: [
        { pid: 'P1', size: 115 },
        { pid: 'P2', size: 500 },
        { pid: 'P3', size: 358 },
        { pid: 'P4', size: 200 },
        { pid: 'P5', size: 375 },
      ],
    },
  },
  {
    id: 'contig_slide16_var',
    title: 'Variable Partitions (2400K: Holes 150, 350, 710)',
    sourceTag: 'Slide 16 (pp.39–58)',
    input: {
      mode: 'variable',
      strategy: 'first_fit',
      initialBlocks: [
        { id: 'os', size: 300, kind: 'occupied_os', label: 'OS (300)' },
        { id: 'h1', size: 150, kind: 'free', label: 'Hole (150)' },
        { id: 'p2', size: 410, kind: 'occupied_busy', label: 'Busy (410)' },
        { id: 'h2', size: 350, kind: 'free', label: 'Hole (350)' },
        { id: 'p3', size: 480, kind: 'occupied_busy', label: 'Busy (480)' },
        { id: 'h3', size: 710, kind: 'free', label: 'Hole (710)' },
      ],
      requests: [
        { pid: 'P8', size: 115 },
        { pid: 'P9', size: 500 },
        { pid: 'P6', size: 35 },
        { pid: 'P1', size: 200 },
        { pid: 'P4', size: 350 },
      ],
    },
  },
  {
    id: 'contig_final_fall2025',
    title: 'Final Fall 2025: Mixed Partitions [10, 160, 400, 50, 130]',
    sourceTag: 'Final Exam Fall 2025',
    input: {
      mode: 'fixed',
      strategy: 'best_fit',
      initialBlocks: [
        { id: 'os', size: 100, kind: 'occupied_os', label: 'OS' },
        { id: 'b0', size: 10, kind: 'free', label: 'Free 10' },
        { id: 'b1', size: 160, kind: 'free', label: 'Free 160' },
        { id: 'busy1', size: 200, kind: 'occupied_busy', label: 'Busy' },
        { id: 'b2', size: 400, kind: 'free', label: 'Free 400' },
        { id: 'b3', size: 50, kind: 'free', label: 'Free 50' },
        { id: 'busy2', size: 100, kind: 'occupied_busy', label: 'Busy' },
        { id: 'b4', size: 130, kind: 'free', label: 'Free 130' },
      ],
      requests: [
        { pid: 'P1', size: 400 },
        { pid: 'P2', size: 35 },
        { pid: 'P3', size: 125 },
        { pid: 'P4', size: 60 },
      ],
    },
  },
];

export interface AddressPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: AddressTranslationInput;
}

export const CH17_ADDRESS_PRESETS: AddressPreset[] = [
  {
    id: 'addr_slide17_decimal_small',
    title: 'Paging Decimal (Page Size = 4 Bytes)',
    sourceTag: 'Slide 17 (pp.66–84)',
    input: {
      mode: 'paging_decimal',
      pageSize: 4,
      logicalAddresses: [2, 5, 13],
      pageTable: {
        0: { frame: 5, valid: true },
        1: { frame: 6, valid: true },
        2: { frame: 1, valid: true },
        3: { frame: 2, valid: true },
      },
    },
  },
  {
    id: 'addr_slide17_1kb',
    title: 'Paging Decimal 1 KB Pages + Invalid Page Trap',
    sourceTag: 'Slide 17 Sample Q2 (pp.124–137)',
    input: {
      mode: 'paging_decimal',
      pageSize: 1024,
      logicalAddresses: [3085, 42095, 215201, 650000, 2000001],
      tlb: { 3: 6, 41: 9 },
      pageTable: {
        3: { frame: 6, valid: true },
        41: { frame: 9, valid: true },
        210: { frame: 14, valid: true },
        634: { frame: 2, valid: true },
        1953: { frame: null, valid: false },
      },
    },
  },
  {
    id: 'addr_slide17_binary',
    title: 'Binary Bit-Splitting (m=8, n=2, Page Size=4)',
    sourceTag: 'Slide 17 (pp.86–95)',
    input: {
      mode: 'paging_binary',
      mBits: 8,
      nBits: 2,
      logicalBinaries: ['00001111', '00000010', '00001001'],
      pageTable: {
        '0': { frameBinary: '000101', valid: true },
        '1': { frameBinary: '000110', valid: true },
        '2': { frameBinary: '000001', valid: true },
        '3': { frameBinary: '000010', valid: true },
      },
    },
  },
  {
    id: 'addr_slide17_segmentation',
    title: 'Segmentation <s, d> & Limit Trap Check',
    sourceTag: 'Slide 17 (pp.170–172)',
    input: {
      mode: 'segmentation',
      segmentTable: {
        0: { base: 1400, limit: 1000 },
        1: { base: 6300, limit: 400 },
        2: { base: 4300, limit: 400 },
        3: { base: 3200, limit: 1100 },
        4: { base: 4700, limit: 1000 },
      },
      requests: [
        { seg: 0, offset: 430 },
        { seg: 1, offset: 10 },
        { seg: 2, offset: 500 },
        { seg: 3, offset: 400 },
        { seg: 4, offset: 112 },
      ],
    },
  },
];

export interface PageReplacementPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: PageReplacementInput;
}

export const CH18_PAGE_PRESETS: PageReplacementPreset[] = [
  {
    id: 'page_slide18_classic',
    title: 'Classic Reference String (3 Frames — FIFO/Optimal/LRU)',
    sourceTag: 'Slide 18 (pp.29–34)',
    input: {
      algorithm: 'FIFO',
      frameCount: 3,
      referenceString: [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1],
    },
  },
  {
    id: 'page_slide18_counting',
    title: 'Counting String LFU / MFU (3 Frames — Whiteboard Trace)',
    sourceTag: 'Slide 18 (pp.42–43) + Whiteboard',
    input: {
      algorithm: 'LFU',
      frameCount: 3,
      referenceString: [6, 3, 2, 1, 2, 3, 6, 7, 3, 2, 1, 2, 6, 5, 1, 2, 4, 3, 2, 1],
    },
  },
  {
    id: 'page_final_fall2023_q5',
    title: 'Final Fall 2023 Q5 (4 Frames — LRU & MFU)',
    sourceTag: 'Final Exam Fall 2023 Q5',
    input: {
      algorithm: 'LRU',
      frameCount: 4,
      referenceString: [6, 3, 6, 1, 2, 7, 6, 3, 1, 2, 7, 2, 6, 3, 1, 5, 4, 2, 3, 1],
    },
  },
];

// ============================================================================
// CHAPTER 19: MASS STORAGE / DISK SCHEDULING PRESETS
// ============================================================================

export interface DiskPreset {
  id: string;
  title: string;
  sourceTag: string;
  input: DiskInput;
}

export const CH19_DISK_PRESETS: DiskPreset[] = [
  {
    id: 'disk_slide19_standard',
    title: 'Disk Queue (0..199, Head = 53)',
    sourceTag: 'Slide 19 (pp.6–11)',
    input: {
      algorithm: 'FCFS',
      maxCylinder: 199,
      head: 53,
      direction: 'DOWN',
      queue: [98, 183, 37, 122, 14, 124, 65, 67],
    },
  },
  {
    id: 'disk_slide19_exam_review',
    title: 'Exam Review (0..4999, Prev = 125 -> Head = 143)',
    sourceTag: 'Slide 19 Review (pp.13–17)',
    input: {
      algorithm: 'CLOOK',
      maxCylinder: 4999,
      head: 143,
      prevHead: 125,
      queue: [130, 1750, 1022, 1509, 948, 1774, 913, 1470, 86],
    },
  },
];
