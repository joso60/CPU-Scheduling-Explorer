export type ChapterGroup = 'ch03' | 'ch04_08' | 'ch09_12' | 'ch13_15' | 'ch16_18' | 'ch19';

export interface PredictionPrompt {
  question: string;
  expected: string;
  accept?: string[];
  hint?: string;
}

export interface TraceStepBase {
  stepIndex: number;
  title: string;
  action: string;
  susPoint?: string;
  isConcurrent?: boolean;
  concurrentLabels?: string[];
  predictionPrompt?: PredictionPrompt;
}

// ============================================================================
// CHAPTER 03: PROCESSES & THREADS (fork/exec/wait tree + PCB State Trace)
// ============================================================================

export type ProcessLifecycleState = 'New' | 'Ready' | 'Running' | 'Waiting' | 'Terminated' | 'Replaced (exec)';

export interface ForkProcessNode {
  pid: number;
  ppid: number | null;
  name: string;
  state: ProcessLifecycleState;
  depth: number;
  outputs: string[];
  note?: string;
}

export type ForkStmt =
  | { kind: 'fork'; line: number; assignVar?: string; note?: string; susPoint?: string }
  | { kind: 'wait'; line: number; note?: string; susPoint?: string }
  | { kind: 'exec'; line: number; cmd: string; note?: string; susPoint?: string }
  | { kind: 'exit'; line: number; note?: string }
  | { kind: 'print'; line: number; text: string; susPoint?: string }
  | { kind: 'if_pid_zero'; line: number; childStmts: ForkStmt[]; parentStmts?: ForkStmt[]; susPoint?: string }
  | { kind: 'for_fork'; line: number; count: number; bodyPrint?: string; susPoint?: string }
  | { kind: 'logical_fork'; line: number; op: 'and_and' | 'or_or'; afterStmts: ForkStmt[]; susPoint?: string };

export interface ForkProgramInput {
  codeLines: string[];
  statements: ForkStmt[];
}

export interface ForkTraceStep extends TraceStepBase {
  activePids: number[];
  activeLines: number[];
  nodes: ForkProcessNode[];
  totalProcesses: number;
  childProcesses: number;
  totalOutputs: number;
  formulaNote?: string;
}

export function traceForkTree(input: ForkProgramInput): { steps: ForkTraceStep[] } {
  const nodes: ForkProcessNode[] = [
    { pid: 1000, ppid: null, name: 'Parent (P0)', state: 'Running', depth: 0, outputs: [] },
  ];
  let nextPid = 1001;
  let childCounter = 1;
  let outputCounter = 0;
  const steps: ForkTraceStep[] = [];

  const cloneNodes = (): ForkProcessNode[] =>
    nodes.map((n) => ({ ...n, outputs: [...n.outputs] }));

  const pushStep = (partial: Omit<ForkTraceStep, 'stepIndex' | 'nodes' | 'totalProcesses' | 'childProcesses' | 'totalOutputs'>) => {
    steps.push({
      stepIndex: steps.length,
      nodes: cloneNodes(),
      totalProcesses: nodes.length,
      childProcesses: nodes.length - 1,
      totalOutputs: outputCounter,
      ...partial,
    });
  };

  pushStep({
    title: 'Initial Process Loaded',
    action: 'Parent process P0 (PID 1000) enters Running state at line 1.',
    activePids: [1000],
    activeLines: [1],
  });

  // Track which process scopes are currently executing at each tree point
  interface ExecContext {
    pid: number;
    terminated: boolean;
  }

  function runStatements(stmts: ForkStmt[], activeCtxs: ExecContext[]) {
    for (const stmt of stmts) {
      const runnable = activeCtxs.filter((c) => !c.terminated);
      if (runnable.length === 0) break;

      if (stmt.kind === 'fork') {
        const spawned: ExecContext[] = [];
        const newPids: number[] = [];
        for (const ctx of runnable) {
          const parent = nodes.find((n) => n.pid === ctx.pid)!;
          parent.state = 'Ready';
          const cPid = nextPid++;
          const cName = `Child C${childCounter++}`;
          nodes.push({
            pid: cPid,
            ppid: parent.pid,
            name: cName,
            state: 'Ready',
            depth: parent.depth + 1,
            outputs: [],
            note: stmt.assignVar ? `${stmt.assignVar}=0 (child), ${stmt.assignVar}=${cPid} (parent)` : undefined,
          });
          newPids.push(cPid);
          spawned.push({ pid: cPid, terminated: false });
        }
        const allActive = [...runnable.map((c) => c.pid), ...newPids];
        pushStep({
          title: `fork() @ Line ${stmt.line}`,
          action:
            stmt.note ||
            `${runnable.length} active process(es) called fork(), cloning exact address space -> ${nodes.length} total processes.`,
          activePids: allActive,
          activeLines: [stmt.line],
          isConcurrent: allActive.length > 1,
          concurrentLabels: allActive.length > 1 ? allActive.map((pid) => `PID ${pid}`) : undefined,
          susPoint: stmt.susPoint,
          predictionPrompt: {
            question: `After fork() at line ${stmt.line}, how many TOTAL processes exist now?`,
            expected: String(nodes.length),
            hint: 'Each runnable process duplicates itself once on fork().',
          },
        });
        activeCtxs.push(...spawned);
      } else if (stmt.kind === 'for_fork') {
        for (let iter = 0; iter < stmt.count; iter++) {
          const currentRunnable = activeCtxs.filter((c) => !c.terminated);
          const spawned: ExecContext[] = [];
          const newPids: number[] = [];
          for (const ctx of currentRunnable) {
            const parent = nodes.find((n) => n.pid === ctx.pid)!;
            parent.state = 'Ready';
            const cPid = nextPid++;
            const cName = `C${childCounter++} (i=${iter})`;
            nodes.push({
              pid: cPid,
              ppid: parent.pid,
              name: cName,
              state: 'Ready',
              depth: parent.depth + 1,
              outputs: [],
            });
            newPids.push(cPid);
            spawned.push({ pid: cPid, terminated: false });
          }
          const allActive = [...currentRunnable.map((c) => c.pid), ...newPids];
          pushStep({
            title: `Loop Iteration i = ${iter}: fork()`,
            action: `Iteration i=${iter}: ${currentRunnable.length} processes each fork() -> total doubles to ${nodes.length} (2^${iter + 1}).`,
            activePids: allActive,
            activeLines: [stmt.line],
            isConcurrent: true,
            concurrentLabels: [`i=${iter}: ${nodes.length} processes runnable concurrently`],
            susPoint:
              iter === 0
                ? stmt.susPoint ?? 'Both Parent and newly created Child continue to the next loop iteration (2^n formula).'
                : undefined,
            predictionPrompt: {
              question: `Total processes after loop iteration i=${iter}?`,
              expected: String(nodes.length),
              hint: `2^(${iter + 1}) = ${2 ** (iter + 1)}`,
            },
          });
          activeCtxs.push(...spawned);

          if (stmt.bodyPrint) {
            const printRunnable = activeCtxs.filter((c) => !c.terminated);
            for (const ctx of printRunnable) {
              const p = nodes.find((n) => n.pid === ctx.pid)!;
              p.outputs.push(stmt.bodyPrint);
              outputCounter++;
            }
            pushStep({
              title: `Loop Iteration i = ${iter}: printf("${stmt.bodyPrint}")`,
              action: `All ${printRunnable.length} processes execute printf("${stmt.bodyPrint}") -> cumulative outputs = ${outputCounter}.`,
              activePids: printRunnable.map((c) => c.pid),
              activeLines: [stmt.line + 1],
              isConcurrent: true,
              concurrentLabels: [`${printRunnable.length} concurrent printfs`],
              predictionPrompt: {
                question: `How many total "${stmt.bodyPrint}" lines have printed after iteration i=${iter}?`,
                expected: String(outputCounter),
              },
            });
          }
        }
      } else if (stmt.kind === 'logical_fork') {
        // Handle `if (fork() && fork())` or `if (fork() || fork())`
        const firstNew: ExecContext[] = [];
        for (const ctx of runnable) {
          const p = nodes.find((n) => n.pid === ctx.pid)!;
          const cPid = nextPid++;
          nodes.push({
            pid: cPid,
            ppid: p.pid,
            name: `C${childCounter++}`,
            state: 'Ready',
            depth: p.depth + 1,
            outputs: [],
            note: '1st fork() returns 0 (false)',
          });
          firstNew.push({ pid: cPid, terminated: false });
        }

        const eval1Winners = stmt.op === 'and_and' ? runnable : firstNew;
        const shortCircuited = stmt.op === 'and_and' ? firstNew : runnable;

        pushStep({
          title: `1st fork() in ${stmt.op === 'and_and' ? '&&' : '||'} Expression`,
          action: `1st fork() returns >0 to Parent and 0 to Child. ${
            stmt.op === 'and_and'
              ? 'Child (0 = FALSE) short-circuits && and skips 2nd fork()!'
              : 'Parent (>0 = TRUE) short-circuits || and skips 2nd fork()!'
          }`,
          activePids: [...runnable.map((c) => c.pid), ...firstNew.map((c) => c.pid)],
          activeLines: [stmt.line],
          isConcurrent: true,
          susPoint:
            stmt.susPoint ??
            (stmt.op === 'and_and'
              ? 'Short-Circuit Trap (&&): Child receives 0 (false), so it does NOT evaluate the right-hand fork()!'
              : 'Short-Circuit Trap (||): Parent receives non-zero (true), so it does NOT evaluate the right-hand fork()!'),
        });

        const secondNew: ExecContext[] = [];
        for (const ctx of eval1Winners) {
          const p = nodes.find((n) => n.pid === ctx.pid)!;
          const cPid = nextPid++;
          nodes.push({
            pid: cPid,
            ppid: p.pid,
            name: `C${childCounter++}`,
            state: 'Ready',
            depth: p.depth + 1,
            outputs: [],
            note: '2nd fork() child',
          });
          secondNew.push({ pid: cPid, terminated: false });
        }

        pushStep({
          title: `2nd fork() Executed Only by Non-Short-Circuited Branch`,
          action: `Only ${eval1Winners.length} process(es) reach the 2nd fork(). Total processes now = ${nodes.length}.`,
          activePids: [...eval1Winners.map((c) => c.pid), ...secondNew.map((c) => c.pid)],
          activeLines: [stmt.line],
          isConcurrent: true,
          predictionPrompt: {
            question: `Total processes created (including original Parent) after the condition?`,
            expected: String(nodes.length),
          },
        });

        activeCtxs.push(...shortCircuited, ...secondNew);
        const trueBranchCtxs = stmt.op === 'and_and' ? runnable : [...runnable, ...secondNew];
        if (stmt.afterStmts.length > 0 && trueBranchCtxs.length > 0) {
          runStatements(stmt.afterStmts, trueBranchCtxs);
        }
      } else if (stmt.kind === 'if_pid_zero') {
        // Last spawned children are pid==0; original parents are pid > 0
        const childrenCtx = runnable.filter((c) => {
          const node = nodes.find((n) => n.pid === c.pid)!;
          return node.ppid !== null;
        });
        const parentsCtx = runnable.filter((c) => {
          const node = nodes.find((n) => n.pid === c.pid)!;
          return node.ppid === null;
        });
        pushStep({
          title: `Branch Check if (pid == 0) @ Line ${stmt.line}`,
          action: `Child process(es) [${childrenCtx.map((c) => c.pid).join(', ')}] take the TRUE branch; Parent [${parentsCtx
            .map((c) => c.pid)
            .join(', ')}] takes ELSE branch simultaneously.`,
          activePids: runnable.map((c) => c.pid),
          activeLines: [stmt.line],
          isConcurrent: childrenCtx.length > 0 && parentsCtx.length > 0,
          concurrentLabels: ['Parent (pid > 0) -> ELSE', 'Child (pid == 0) -> IF'],
          susPoint: stmt.susPoint,
        });
        if (childrenCtx.length > 0) runStatements(stmt.childStmts, childrenCtx);
        if (stmt.parentStmts && parentsCtx.length > 0) runStatements(stmt.parentStmts, parentsCtx);
      } else if (stmt.kind === 'exec') {
        for (const ctx of runnable) {
          const n = nodes.find((node) => node.pid === ctx.pid)!;
          n.state = 'Replaced (exec)';
          n.note = `Replaced image via ${stmt.cmd}`;
          ctx.terminated = true;
        }
        pushStep({
          title: `${stmt.cmd} @ Line ${stmt.line}`,
          action: `PID ${runnable.map((c) => c.pid).join(', ')} replaces its memory image with "${stmt.cmd}". Subsequent lines in this branch never run!`,
          activePids: runnable.map((c) => c.pid),
          activeLines: [stmt.line],
          susPoint:
            stmt.susPoint ??
            'Exam Trap: exec() never returns on success. Code immediately after exec() only executes if exec() fails.',
        });
      } else if (stmt.kind === 'wait') {
        for (const ctx of runnable) {
          const n = nodes.find((node) => node.pid === ctx.pid)!;
          n.state = 'Waiting';
          n.note = 'Blocked in wait(NULL) until child terminates';
        }
        pushStep({
          title: `wait(NULL) @ Line ${stmt.line}`,
          action: `Parent PID ${runnable.map((c) => c.pid).join(', ')} moves from Running -> Waiting until its child calls exit().`,
          activePids: runnable.map((c) => c.pid),
          activeLines: [stmt.line],
          susPoint: stmt.susPoint,
        });
      } else if (stmt.kind === 'print') {
        for (const ctx of runnable) {
          const n = nodes.find((node) => node.pid === ctx.pid)!;
          n.state = 'Running';
          n.outputs.push(stmt.text);
          outputCounter++;
        }
        pushStep({
          title: `printf("${stmt.text}") @ Line ${stmt.line}`,
          action: `${runnable.length} active process(es) execute printf("${stmt.text}") -> total printed lines = ${outputCounter}.`,
          activePids: runnable.map((c) => c.pid),
          activeLines: [stmt.line],
          isConcurrent: runnable.length > 1,
          concurrentLabels: runnable.length > 1 ? [`${runnable.length} concurrent printfs`] : undefined,
          susPoint: stmt.susPoint,
          predictionPrompt: {
            question: `Total output count so far?`,
            expected: String(outputCounter),
          },
        });
      } else if (stmt.kind === 'exit') {
        for (const ctx of runnable) {
          const n = nodes.find((node) => node.pid === ctx.pid)!;
          n.state = 'Terminated';
          ctx.terminated = true;
        }
        // Wake waiting parents whose children terminated
        for (const p of nodes) {
          if (p.state === 'Waiting') {
            p.state = 'Ready';
            p.note = 'Resumed from wait() after child exit';
          }
        }
        pushStep({
          title: `exit(0) @ Line ${stmt.line}`,
          action: `PID ${runnable.map((c) => c.pid).join(', ')} terminates and wakes any waiting parent.`,
          activePids: runnable.map((c) => c.pid),
          activeLines: [stmt.line],
        });
      }
    }
  }

  runStatements(input.statements, [{ pid: 1000, terminated: false }]);

  pushStep({
    title: 'Trace Complete',
    action: `Final Count -> Total Processes = ${nodes.length} (Children = ${nodes.length - 1}), Printed Lines = ${outputCounter}.`,
    activePids: [],
    activeLines: [],
    formulaNote: `Total = ${nodes.length}, Children = ${nodes.length - 1}`,
  });

  return { steps };
}

export interface PCBRecord {
  pid: string;
  state: ProcessLifecycleState;
  pc: string;
  registers: string;
  priorityOrQueue: string;
}

export interface PCBEventInput {
  title: string;
  action: string;
  cpuOwner: string;
  ioOwner?: string;
  updates: Partial<PCBRecord> & { pid: string };
  secondaryUpdate?: Partial<PCBRecord> & { pid: string };
  susPoint?: string;
  isConcurrent?: boolean;
  predictionPrompt?: PredictionPrompt;
}

export interface PCBTraceStep extends TraceStepBase {
  cpuOwner: string;
  ioOwner?: string;
  pcbs: PCBRecord[];
  readyQueue: string[];
  waitingQueue: string[];
}

export function tracePCBContextSwitch(
  initialPCBs: PCBRecord[],
  events: PCBEventInput[]
): { steps: PCBTraceStep[] } {
  const pcbs: PCBRecord[] = initialPCBs.map((p) => ({ ...p }));
  const computeQueues = () => ({
    readyQueue: pcbs.filter((p) => p.state === 'Ready').map((p) => p.pid),
    waitingQueue: pcbs.filter((p) => p.state === 'Waiting').map((p) => p.pid),
  });

  const steps: PCBTraceStep[] = [
    {
      stepIndex: 0,
      title: 'Initial OS State',
      action: 'Process Control Blocks initialized in kernel memory.',
      cpuOwner: pcbs.find((p) => p.state === 'Running')?.pid ?? 'Idle',
      pcbs: pcbs.map((p) => ({ ...p })),
      ...computeQueues(),
    },
  ];

  for (const ev of events) {
    const applyUpdate = (u: Partial<PCBRecord> & { pid: string }) => {
      const target = pcbs.find((p) => p.pid === u.pid);
      if (target) Object.assign(target, u);
    };
    applyUpdate(ev.updates);
    if (ev.secondaryUpdate) applyUpdate(ev.secondaryUpdate);

    steps.push({
      stepIndex: steps.length,
      title: ev.title,
      action: ev.action,
      cpuOwner: ev.cpuOwner,
      ioOwner: ev.ioOwner,
      pcbs: pcbs.map((p) => ({ ...p })),
      ...computeQueues(),
      susPoint: ev.susPoint,
      isConcurrent: ev.isConcurrent,
      concurrentLabels: ev.isConcurrent
        ? [`CPU: ${ev.cpuOwner}`, ev.ioOwner ? `I/O Device: ${ev.ioOwner}` : 'Dispatcher']
        : undefined,
      predictionPrompt: ev.predictionPrompt,
    });
  }

  return { steps };
}

// ============================================================================
// CHAPTERS 13–15: DEADLOCKS (RAG/WFG, BANKER'S, DEADLOCK DETECTION)
// ============================================================================

export interface RAGNodeProcess {
  id: string;
  x: number;
  y: number;
  finished?: boolean;
}

export interface RAGNodeResource {
  id: string;
  instances: number;
  x: number;
  y: number;
}

export interface RAGEdge {
  from: string;
  to: string;
  kind: 'assignment' | 'request' | 'claim';
  highlighted?: boolean;
}

export type RAGAction =
  | { kind: 'inspect'; title: string; action: string; susPoint?: string; highlightEdges?: string[] }
  | {
      kind: 'add_request';
      process: string;
      resource: string;
      title: string;
      action: string;
      susPoint?: string;
      predictionPrompt?: PredictionPrompt;
    }
  | {
      kind: 'convert_claim_to_assignment';
      process: string;
      resource: string;
      revertIfCycle?: boolean;
      title: string;
      action: string;
      susPoint?: string;
      predictionPrompt?: PredictionPrompt;
    }
  | {
      kind: 'finish_process';
      process: string;
      title: string;
      action: string;
      susPoint?: string;
      predictionPrompt?: PredictionPrompt;
    };

export interface RAGInput {
  processes: RAGNodeProcess[];
  resources: RAGNodeResource[];
  edges: RAGEdge[];
  actions: RAGAction[];
  mode: 'rag' | 'avoidance' | 'wait_for';
}

export interface RAGTraceStep extends TraceStepBase {
  processes: RAGNodeProcess[];
  resources: RAGNodeResource[];
  edges: RAGEdge[];
  cycleDetected: string[] | null;
  verdict: 'SAFE' | 'NO_DEADLOCK' | 'DEADLOCK' | 'UNSAFE_DENIED' | 'CHECKING';
  waitForPairs: Array<{ from: string; to: string; via: string }>;
}

function findGraphCycle(nodes: string[], directedEdges: Array<[string, string]>): string[] | null {
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n, []);
  for (const [u, v] of directedEdges) {
    adj.get(u)?.push(v);
  }
  const color = new Map<string, 0 | 1 | 2>();
  const parent = new Map<string, string | null>();
  for (const n of nodes) color.set(n, 0);

  for (const start of nodes) {
    if (color.get(start) !== 0) continue;
    const stack: Array<{ u: string; idx: number }> = [{ u: start, idx: 0 }];
    color.set(start, 1);
    parent.set(start, null);

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const neighbors = adj.get(top.u) ?? [];
      if (top.idx < neighbors.length) {
        const v = neighbors[top.idx++];
        if (color.get(v) === 0) {
          color.set(v, 1);
          parent.set(v, top.u);
          stack.push({ u: v, idx: 0 });
        } else if (color.get(v) === 1) {
          // Reconstruct cycle
          const cycle: string[] = [v];
          for (let i = stack.length - 1; i >= 0; i--) {
            cycle.push(stack[i].u);
            if (stack[i].u === v) break;
          }
          return cycle.reverse();
        }
      } else {
        color.set(top.u, 2);
        stack.pop();
      }
    }
  }
  return null;
}

export function traceRAG(input: RAGInput): { steps: RAGTraceStep[] } {
  const procs = input.processes.map((p) => ({ ...p, finished: false }));
  const res = input.resources.map((r) => ({ ...r }));
  let edges: RAGEdge[] = input.edges.map((e) => ({ ...e, highlighted: false }));

  const computeAnalysis = (curEdges: RAGEdge[], forceUnsafe = false) => {
    const allNodeIds = [...procs.map((p) => p.id), ...res.map((r) => r.id)];
    const directed: Array<[string, string]> = curEdges.map((e) => [e.from, e.to]);
    const cycle = findGraphCycle(allNodeIds, directed);

    const waitForPairs: Array<{ from: string; to: string; via: string }> = [];
    for (const req of curEdges.filter((e) => e.kind === 'request')) {
      for (const assign of curEdges.filter((e) => e.kind === 'assignment' && e.from === req.to)) {
        waitForPairs.push({ from: req.from, to: assign.to, via: req.to });
      }
    }

    const multiInstance = res.some((r) => r.instances > 1);
    let verdict: RAGTraceStep['verdict'] = 'CHECKING';
    if (forceUnsafe) {
      verdict = 'UNSAFE_DENIED';
    } else if (input.mode === 'avoidance') {
      verdict = cycle ? 'UNSAFE_DENIED' : 'SAFE';
    } else if (!cycle) {
      verdict = 'NO_DEADLOCK';
    } else if (!multiInstance) {
      verdict = 'DEADLOCK';
    } else {
      // Multi-instance: check if at least one unfinished process has all its requests satisfiable
      const activeProcs = procs.filter((p) => !p.finished);
      const canAnyFinish = activeProcs.some((p) => {
        const pReqs = curEdges.filter((e) => e.kind === 'request' && e.from === p.id);
        return pReqs.every((req) => {
          const rObj = res.find((r) => r.id === req.to);
          if (!rObj) return false;
          const assignedCount = curEdges.filter((e) => e.kind === 'assignment' && e.from === rObj.id).length;
          return rObj.instances - assignedCount >= 1;
        });
      });
      verdict = canAnyFinish ? 'NO_DEADLOCK' : 'DEADLOCK';
    }

    return { cycle, waitForPairs, verdict };
  };

  const steps: RAGTraceStep[] = [];
  const initAnalysis = computeAnalysis(edges);
  steps.push({
    stepIndex: 0,
    title: 'Initial Resource Allocation Graph',
    action: `${procs.length} processes, ${res.length} resource types (${edges.length} edges).`,
    processes: procs.map((p) => ({ ...p })),
    resources: res.map((r) => ({ ...r })),
    edges: edges.map((e) => ({ ...e })),
    cycleDetected: initAnalysis.cycle,
    verdict: initAnalysis.verdict,
    waitForPairs: initAnalysis.waitForPairs,
  });

  for (const act of input.actions) {
    edges = edges.map((e) => ({ ...e, highlighted: false }));
    let forceUnsafe = false;

    if (act.kind === 'inspect' && act.highlightEdges) {
      const set = new Set(act.highlightEdges);
      edges = edges.map((e) => ({ ...e, highlighted: set.has(`${e.from}->${e.to}`) }));
    } else if (act.kind === 'add_request') {
      edges.push({ from: act.process, to: act.resource, kind: 'request', highlighted: true });
    } else if (act.kind === 'convert_claim_to_assignment') {
      // Replace claim or request edge P->R with assignment R->P
      const without = edges.filter(
        (e) => !((e.from === act.process && e.to === act.resource) && (e.kind === 'claim' || e.kind === 'request'))
      );
      const trialEdges: RAGEdge[] = [
        ...without,
        { from: act.resource, to: act.process, kind: 'assignment', highlighted: true },
      ];
      const checkTrial = computeAnalysis(trialEdges);
      if (act.revertIfCycle && checkTrial.cycle) {
        forceUnsafe = true;
        edges = trialEdges;
        const analysis = computeAnalysis(edges, true);
        steps.push({
          stepIndex: steps.length,
          title: act.title,
          action: act.action,
          susPoint: act.susPoint,
          predictionPrompt: act.predictionPrompt,
          processes: procs.map((p) => ({ ...p })),
          resources: res.map((r) => ({ ...r })),
          edges: edges.map((e) => ({ ...e })),
          cycleDetected: analysis.cycle,
          verdict: 'UNSAFE_DENIED',
          waitForPairs: analysis.waitForPairs,
        });
        // Revert edge in next note
        edges = without.concat({ from: act.process, to: act.resource, kind: 'claim', highlighted: true });
        continue;
      }
      edges = trialEdges;
    } else if (act.kind === 'finish_process') {
      const pObj = procs.find((p) => p.id === act.process);
      if (pObj) pObj.finished = true;
      edges = edges.filter((e) => e.from !== act.process && e.to !== act.process);
    }

    const analysis = computeAnalysis(edges, forceUnsafe);
    steps.push({
      stepIndex: steps.length,
      title: act.title,
      action: act.action,
      susPoint: act.susPoint,
      predictionPrompt: 'predictionPrompt' in act ? act.predictionPrompt : undefined,
      processes: procs.map((p) => ({ ...p })),
      resources: res.map((r) => ({ ...r })),
      edges: edges.map((e) => ({ ...e })),
      cycleDetected: analysis.cycle,
      verdict: analysis.verdict,
      waitForPairs: analysis.waitForPairs,
    });
  }

  return { steps };
}

export interface BankerInput {
  resourceNames: string[];
  processes: string[];
  allocation: number[][];
  max: number[][];
  available: number[];
  resourceRequest?: {
    processIndex: number;
    request: number[];
  };
}

export interface BankerStepRow {
  stepNum: number;
  process: string;
  workBefore: number[];
  workAfter: number[];
  need: number[];
  finishSnapshot: boolean[];
}

export interface BankerTraceStep extends TraceStepBase {
  phase: 'need_calc' | 'request_check' | 'safety_scan' | 'finish';
  checkingIndex: number | null;
  work: number[];
  available: number[];
  allocation: number[][];
  max: number[][];
  need: number[][];
  totalResources: number[];
  finish: boolean[];
  safeSequence: string[];
  examRows: BankerStepRow[];
  isSafe: boolean | null;
  requestGranted?: boolean | null;
}

export function traceBanker(input: BankerInput): { steps: BankerTraceStep[] } {
  const n = input.processes.length;
  const m = input.resourceNames.length;
  const alloc = input.allocation.map((r) => [...r]);
  const max = input.max.map((r) => [...r]);
  let avail = [...input.available];

  const calcNeed = () =>
    alloc.map((row, i) => row.map((val, j) => max[i][j] - val));

  const totalResources = Array.from({ length: m }, (_, j) =>
    avail[j] + alloc.reduce((acc, row) => acc + row[j], 0)
  );

  let need = calcNeed();
  const steps: BankerTraceStep[] = [];
  let finish = Array<boolean>(n).fill(false);
  let work = [...avail];
  let safeSeq: string[] = [];
  let examRows: BankerStepRow[] = [];

  const pushBankerStep = (
    partial: Omit<
      BankerTraceStep,
      | 'stepIndex'
      | 'allocation'
      | 'max'
      | 'need'
      | 'totalResources'
      | 'available'
      | 'work'
      | 'finish'
      | 'safeSequence'
      | 'examRows'
    >
  ) => {
    steps.push({
      stepIndex: steps.length,
      allocation: alloc.map((r) => [...r]),
      max: max.map((r) => [...r]),
      need: need.map((r) => [...r]),
      totalResources: [...totalResources],
      available: [...avail],
      work: [...work],
      finish: [...finish],
      safeSequence: [...safeSeq],
      examRows: examRows.map((row) => ({
        ...row,
        workBefore: [...row.workBefore],
        workAfter: [...row.workAfter],
        need: [...row.need],
        finishSnapshot: [...row.finishSnapshot],
      })),
      ...partial,
    });
  };

  pushBankerStep({
    phase: 'need_calc',
    checkingIndex: null,
    isSafe: null,
    requestGranted: null,
    title: 'Step 1: Compute Need Matrix (Max - Allocation) & Total Resources',
    action: `Total = Sum(Allocation) + Available = [${totalResources.join(', ')}]. Need[i] computed for all ${n} processes.`,
    predictionPrompt: {
      question: `What is Need[${input.processes[0]}] (${input.resourceNames.join(', ')})?`,
      expected: need[0].join(','),
      accept: [need[0].join(' '), `[${need[0].join(',')}]`, `[${need[0].join(', ')}]`],
      hint: `Max[${input.processes[0]}] - Allocation[${input.processes[0]}]`,
    },
  });

  // Handle Optional Resource Request Protocol
  if (input.resourceRequest) {
    const { processIndex, request } = input.resourceRequest;
    const pName = input.processes[processIndex];
    const leNeed = request.every((v, j) => v <= need[processIndex][j]);
    const leAvail = request.every((v, j) => v <= avail[j]);

    pushBankerStep({
      phase: 'request_check',
      checkingIndex: processIndex,
      isSafe: null,
      requestGranted: null,
      title: `Resource Request Check: ${pName} requests (${request.join(', ')})`,
      action: `1) Request <= Need[${pName}]? (${request.join(',')}) <= (${need[processIndex].join(',')}) -> ${
        leNeed ? 'PASS' : 'FAIL (Exceeded Max Claim!)'
      }. 2) Request <= Available? (${request.join(',')}) <= (${avail.join(',')}) -> ${
        leAvail ? 'PASS' : 'FAIL (Must Wait — Not Enough Available!)'
      }.`,
      susPoint: !leNeed
        ? 'Error Condition: Request exceeds process maximum claim (Need).'
        : !leAvail
        ? 'Blocked Condition: Resources unavailable right now; process must wait.'
        : undefined,
      predictionPrompt: {
        question: `Does (${request.join(', ')}) pass both Request <= Need and Request <= Available? (YES/NO)`,
        expected: leNeed && leAvail ? 'YES' : 'NO',
        accept: leNeed && leAvail ? ['true', 'pass'] : ['false', 'fail'],
      },
    });

    if (!leNeed || !leAvail) {
      pushBankerStep({
        phase: 'finish',
        checkingIndex: processIndex,
        isSafe: false,
        requestGranted: false,
        title: `Request Denied Immediately (${pName})`,
        action: `${pName} must wait without altering state because ${
          !leNeed ? 'Request > Need' : 'Request > Available'
        }.`,
      });
      return { steps };
    }

    // Pretend Allocation
    for (let j = 0; j < m; j++) {
      avail[j] -= request[j];
      alloc[processIndex][j] += request[j];
      need[processIndex][j] -= request[j];
    }
    work = [...avail];

    pushBankerStep({
      phase: 'request_check',
      checkingIndex: processIndex,
      isSafe: null,
      requestGranted: null,
      title: `Pretend-Allocate State Applied for ${pName}`,
      action: `New Available = [${avail.join(', ')}], Alloc[${pName}] = [${alloc[processIndex].join(
        ', '
      )}], Need[${pName}] = [${need[processIndex].join(', ')}]. Now run Safety Algorithm.`,
      susPoint: 'Remember: This allocation is TENTATIVE. If no safe sequence exists, revert to original state and force process to wait.',
      predictionPrompt: {
        question: `What is the tentative Work/Available vector after subtracting (${request.join(',')})?`,
        expected: avail.join(','),
        accept: [avail.join(' '), `[${avail.join(',')}]`, `[${avail.join(', ')}]`],
      },
    });
  }

  // Run Safety Algorithm Scan
  let progressMade = true;
  while (safeSeq.length < n && progressMade) {
    progressMade = false;
    for (let i = 0; i < n; i++) {
      if (finish[i]) continue;
      const canRun = need[i].every((val, j) => val <= work[j]);
      if (canRun) {
        const workBefore = [...work];
        for (let j = 0; j < m; j++) work[j] += alloc[i][j];
        finish[i] = true;
        safeSeq.push(input.processes[i]);
        examRows.push({
          stepNum: examRows.length + 1,
          process: input.processes[i],
          workBefore,
          workAfter: [...work],
          need: [...need[i]],
          finishSnapshot: [...finish],
        });
        progressMade = true;

        pushBankerStep({
          phase: 'safety_scan',
          checkingIndex: i,
          isSafe: null,
          requestGranted: null,
          title: `Safety Scan -> Grant ${input.processes[i]} (Step ${examRows.length})`,
          action: `Need[${input.processes[i]}]=[${need[i].join(',')}] <= Work=[${workBefore.join(
            ','
          )}]. Execute ${input.processes[i]} & release Allocation=[${alloc[i].join(',')}]. New Work = [${work.join(',')}].`,
          predictionPrompt: {
            question: `After ${input.processes[i]} releases its allocation, what is the new Work vector?`,
            expected: work.join(','),
            accept: [work.join(' '), `[${work.join(',')}]`, `[${work.join(', ')}]`],
            hint: `Work [${workBefore.join(',')}] + Allocation[${input.processes[i]}] [${alloc[i].join(',')}]`,
          },
        });
      } else {
        pushBankerStep({
          phase: 'safety_scan',
          checkingIndex: i,
          isSafe: null,
          requestGranted: null,
          title: `Check ${input.processes[i]} -> Skipped (Must Wait)`,
          action: `Need[${input.processes[i]}]=[${need[i].join(',')}] > Work=[${work.join(',')}]. Cannot satisfy yet.`,
        });
      }
    }
  }

  const isSafe = finish.every(Boolean);
  pushBankerStep({
    phase: 'finish',
    checkingIndex: null,
    isSafe,
    requestGranted: input.resourceRequest ? isSafe : null,
    title: isSafe
      ? `SAFE STATE Verified${input.resourceRequest ? ' -> Request GRANTED' : ''}`
      : `UNSAFE STATE${input.resourceRequest ? ' -> Request DENIED (Revert State)' : ''}`,
    action: isSafe
      ? `All processes finished. Safe Sequence: <${safeSeq.join(', ')}>. Final Work = [${work.join(', ')}] (matches Total Resources).`
      : `No remaining unfinished process satisfies Need <= Work. Processes stuck: [${input.processes
          .filter((_, idx) => !finish[idx])
          .join(', ')}].`,
    susPoint: !isSafe
      ? input.resourceRequest
        ? 'Unsafe != immediate deadlock, BUT request MUST be denied and state rolled back!'
        : 'System cannot guarantee a safe execution sequence.'
      : undefined,
  });

  return { steps };
}

export interface DetectionInput {
  resourceNames: string[];
  processes: string[];
  allocation: number[][];
  request: number[][];
  available: number[];
}

export interface DetectionTraceStep extends TraceStepBase {
  checkingIndex: number | null;
  work: number[];
  finish: boolean[];
  executionOrder: string[];
  deadlockedProcesses: string[];
  examRows: BankerStepRow[];
  isDeadlocked: boolean | null;
}

export function traceDeadlockDetection(input: DetectionInput): { steps: DetectionTraceStep[] } {
  const n = input.processes.length;
  const m = input.resourceNames.length;
  let work = [...input.available];
  const finish = input.allocation.map((allocRow) => allocRow.every((v) => v === 0));
  const execOrder: string[] = [];
  const examRows: BankerStepRow[] = [];
  const steps: DetectionTraceStep[] = [];

  const pushStep = (
    partial: Omit<DetectionTraceStep, 'stepIndex' | 'work' | 'finish' | 'executionOrder' | 'deadlockedProcesses' | 'examRows'>
  ) => {
    steps.push({
      stepIndex: steps.length,
      work: [...work],
      finish: [...finish],
      executionOrder: [...execOrder],
      deadlockedProcesses: input.processes.filter((_, idx) => !finish[idx]),
      examRows: examRows.map((r) => ({
        ...r,
        workBefore: [...r.workBefore],
        workAfter: [...r.workAfter],
        need: [...r.need],
        finishSnapshot: [...r.finishSnapshot],
      })),
      ...partial,
    });
  };

  pushStep({
    checkingIndex: null,
    isDeadlocked: null,
    title: 'Initialize Work & Finish Vectors',
    action: `Work = Available = [${work.join(', ')}]. Finish[i] = true iff Allocation[i] == 0.`,
    susPoint: 'Unlike Banker’s Algorithm, Deadlock Detection uses current Request[i] matrix directly (not Max or Need).',
  });

  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (finish[i]) continue;
      const canRun = input.request[i].every((req, j) => req <= work[j]);
      if (canRun) {
        const workBefore = [...work];
        for (let j = 0; j < m; j++) work[j] += input.allocation[i][j];
        finish[i] = true;
        execOrder.push(input.processes[i]);
        examRows.push({
          stepNum: examRows.length + 1,
          process: input.processes[i],
          workBefore,
          workAfter: [...work],
          need: [...input.request[i]],
          finishSnapshot: [...finish],
        });
        progress = true;

        pushStep({
          checkingIndex: i,
          isDeadlocked: null,
          title: `Select ${input.processes[i]} -> Finish = true`,
          action: `Request[${input.processes[i]}]=[${input.request[i].join(',')}] <= Work=[${workBefore.join(
            ','
          )}]. Release Allocation=[${input.allocation[i].join(',')}] -> Work = [${work.join(',')}].`,
          predictionPrompt: {
            question: `What is Work after ${input.processes[i]} finishes?`,
            expected: work.join(','),
            accept: [work.join(' '), `[${work.join(',')}]`, `[${work.join(', ')}]`],
          },
        });
      } else {
        pushStep({
          checkingIndex: i,
          isDeadlocked: null,
          title: `Skip ${input.processes[i]} (Request > Work)`,
          action: `Request[${input.processes[i]}]=[${input.request[i].join(',')}] > Work=[${work.join(',')}].`,
        });
      }
    }
  }

  const deadlocked = input.processes.filter((_, idx) => !finish[idx]);
  pushStep({
    checkingIndex: null,
    isDeadlocked: deadlocked.length > 0,
    title: deadlocked.length > 0 ? 'DEADLOCK DETECTED!' : 'NO DEADLOCK Detected',
    action:
      deadlocked.length > 0
        ? `Processes with Finish[i] == false are deadlocked: { ${deadlocked.join(', ')} }.`
        : `All processes finished in order <${execOrder.join(', ')}>. System is deadlock-free.`,
    susPoint:
      deadlocked.length > 0
        ? `Even one unsatisfied unit in Request vector leaves { ${deadlocked.join(', ')} } in circular deadlock.`
        : undefined,
  });

  return { steps };
}


// ============================================================================
// CHAPTERS 16–18: MEMORY & VIRTUAL MEMORY MANAGEMENT
// ============================================================================

export type AllocationStrategy = 'first_fit' | 'best_fit' | 'worst_fit';
export type PartitionMode = 'fixed' | 'variable';

export interface MemoryBlock {
  id: string;
  size: number;
  kind: 'free' | 'occupied_os' | 'occupied_busy' | 'allocated_proc';
  label: string;
  internalFrag?: number;
}

export interface ContiguousRequest {
  pid: string;
  size: number;
}

export interface ContiguousInput {
  mode: PartitionMode;
  strategy: AllocationStrategy;
  initialBlocks: MemoryBlock[];
  requests: ContiguousRequest[];
}

export interface ContiguousTraceStep extends TraceStepBase {
  blocks: MemoryBlock[];
  currentRequest: ContiguousRequest | null;
  chosenBlockId: string | null;
  allocatedMap: Array<{ pid: string; size: number; partitionSize: number; internalFrag: number }>;
  unallocated: ContiguousRequest[];
  totalInternalFrag: number;
  totalFreeRemaining: number;
  externalFrag: number;
}

export function traceContiguousAllocation(input: ContiguousInput): { steps: ContiguousTraceStep[] } {
  let blocks: MemoryBlock[] = input.initialBlocks.map((b) => ({ ...b }));
  const allocatedMap: Array<{ pid: string; size: number; partitionSize: number; internalFrag: number }> = [];
  const unallocated: ContiguousRequest[] = [];
  let totalIF = 0;

  const computeTotals = (curBlocks: MemoryBlock[], unalloc: ContiguousRequest[]) => {
    const freeRemaining = curBlocks.filter((b) => b.kind === 'free').reduce((acc, b) => acc + b.size, 0);
    const minUnalloc = unalloc.length > 0 ? Math.min(...unalloc.map((u) => u.size)) : Infinity;
    const ef = unalloc.length > 0 && freeRemaining >= minUnalloc ? freeRemaining : 0;
    return { freeRemaining, ef };
  };

  const steps: ContiguousTraceStep[] = [];
  const initTotals = computeTotals(blocks, unallocated);
  steps.push({
    stepIndex: 0,
    title: `Initial Memory Layout (${input.mode === 'fixed' ? 'Fixed Partitions' : 'Variable Partitions'})`,
    action: `Strategy: ${input.strategy.replace('_', ' ').toUpperCase()}. Total free memory = ${initTotals.freeRemaining} KB.`,
    blocks: blocks.map((b) => ({ ...b })),
    currentRequest: null,
    chosenBlockId: null,
    allocatedMap: [],
    unallocated: [],
    totalInternalFrag: 0,
    totalFreeRemaining: initTotals.freeRemaining,
    externalFrag: 0,
  });

  for (const req of input.requests) {
    const candidates = blocks
      .map((b, idx) => ({ b, idx }))
      .filter(({ b }) => b.kind === 'free' && b.size >= req.size);

    let chosen: { b: MemoryBlock; idx: number } | null = null;
    if (candidates.length > 0) {
      if (input.strategy === 'first_fit') {
        chosen = candidates[0];
      } else if (input.strategy === 'best_fit') {
        chosen = candidates.reduce((best, cur) => (cur.b.size < best.b.size ? cur : best));
      } else {
        chosen = candidates.reduce((worst, cur) => (cur.b.size > worst.b.size ? cur : worst));
      }
    }

    if (!chosen) {
      unallocated.push(req);
      const totals = computeTotals(blocks, unallocated);
      steps.push({
        stepIndex: steps.length,
        title: `Request ${req.pid} (${req.size} KB) -> REJECTED / WAITS`,
        action: `No single free ${input.mode === 'fixed' ? 'partition' : 'hole'} >= ${req.size} KB. Total non-contiguous free = ${totals.freeRemaining} KB.`,
        blocks: blocks.map((b) => ({ ...b })),
        currentRequest: req,
        chosenBlockId: null,
        allocatedMap: [...allocatedMap],
        unallocated: [...unallocated],
        totalInternalFrag: totalIF,
        totalFreeRemaining: totals.freeRemaining,
        externalFrag: totals.ef,
        susPoint:
          totals.freeRemaining >= req.size
            ? `External Fragmentation Trap: Total free memory (${totals.freeRemaining} KB) >= ${req.size} KB, yet ${req.pid} cannot be allocated contiguously -> E.F = ${totals.ef} KB.`
            : `Not enough total free memory (${totals.freeRemaining} KB < ${req.size} KB), so if no other process finishes/waits with >= total free, E.F stays ${totals.ef} KB.`,
        predictionPrompt: {
          question: `Can ${req.pid} (${req.size} KB) fit into any single free block? (YES/NO)`,
          expected: 'NO',
        },
      });
      continue;
    }

    const chosenId = chosen.b.id;
    const origSize = chosen.b.size;
    let stepIF = 0;

    if (input.mode === 'fixed') {
      stepIF = origSize - req.size;
      totalIF += stepIF;
      blocks[chosen.idx] = {
        ...chosen.b,
        kind: 'allocated_proc',
        label: `${req.pid} (${req.size}/${origSize})`,
        internalFrag: stepIF,
      };
    } else {
      const rem = origSize - req.size;
      const replacement: MemoryBlock[] = [
        {
          id: `${chosen.b.id}_${req.pid}`,
          size: req.size,
          kind: 'allocated_proc',
          label: `${req.pid} (${req.size})`,
          internalFrag: 0,
        },
      ];
      if (rem > 0) {
        replacement.push({
          id: `${chosen.b.id}_rem`,
          size: rem,
          kind: 'free',
          label: `Hole (${rem})`,
        });
      }
      blocks.splice(chosen.idx, 1, ...replacement);
    }

    allocatedMap.push({ pid: req.pid, size: req.size, partitionSize: origSize, internalFrag: stepIF });
    const totals = computeTotals(blocks, unallocated);

    steps.push({
      stepIndex: steps.length,
      title: `Allocate ${req.pid} (${req.size} KB) -> Partition/Hole (${origSize} KB)`,
      action:
        input.mode === 'fixed'
          ? `${input.strategy.replace('_', ' ')} picks ${origSize} KB fixed partition -> leftover ${stepIF} KB is Internal Fragmentation.`
          : `${input.strategy.replace('_', ' ')} splits ${origSize} KB hole -> allocates ${req.size} KB, leaving ${origSize - req.size} KB free hole (I.F = 0).`,
      blocks: blocks.map((b) => ({ ...b })),
      currentRequest: req,
      chosenBlockId: input.mode === 'fixed' ? chosenId : `${chosenId}_${req.pid}`,
      allocatedMap: [...allocatedMap],
      unallocated: [...unallocated],
      totalInternalFrag: totalIF,
      totalFreeRemaining: totals.freeRemaining,
      externalFrag: totals.ef,
      predictionPrompt: {
        question: `Which partition/hole size did ${input.strategy.replace('_', ' ')} select for ${req.pid} (${req.size} KB)?`,
        expected: String(origSize),
        hint:
          input.strategy === 'first_fit'
            ? 'First free block >= request size'
            : input.strategy === 'best_fit'
            ? 'Smallest free block >= request size'
            : 'Largest free block >= request size',
      },
    });
  }

  const finalTotals = computeTotals(blocks, unallocated);
  steps.push({
    stepIndex: steps.length,
    title: 'Final Fragmentation Summary',
    action: `Allocated = ${allocatedMap.length}/${input.requests.length} | Internal Fragmentation (I.F) = ${totalIF} | External Fragmentation (E.F) = ${finalTotals.ef}.`,
    blocks: blocks.map((b) => ({ ...b })),
    currentRequest: null,
    chosenBlockId: null,
    allocatedMap: [...allocatedMap],
    unallocated: [...unallocated],
    totalInternalFrag: totalIF,
    totalFreeRemaining: finalTotals.freeRemaining,
    externalFrag: finalTotals.ef,
    susPoint:
      'Dr. Asaad E.F Rule: External Fragmentation = sum(unallocated free holes/partitions) ONLY if one or more processes were rejected AND total free >= min(unallocated process sizes); otherwise E.F = 0.',
  });

  return { steps };
}

export type AddressTranslationInput =
  | {
      mode: 'paging_decimal';
      pageSize: number;
      logicalAddresses: number[];
      pageTable: Record<number, { frame: number | null; valid?: boolean }>;
      tlb?: Record<number, number>;
    }
  | {
      mode: 'paging_binary';
      mBits: number;
      nBits: number;
      logicalBinaries: string[];
      pageTable: Record<string, { frameBinary: string | null; valid?: boolean }>;
    }
  | {
      mode: 'segmentation';
      segmentTable: Record<number, { base: number; limit: number }>;
      requests: Array<{ seg: number; offset: number }>;
    };

export interface AddressTranslationStep extends TraceStepBase {
  mode: AddressTranslationInput['mode'];
  queryIndex: number;
  inputLabel: string;
  splitLeft: string; // p or segment s
  splitRight: string; // d offset
  lookupResult: string;
  physicalAddress: string;
  isTrap: boolean;
  tlbStatus?: 'HIT' | 'MISS' | 'N/A';
}

export function traceAddressTranslation(input: AddressTranslationInput): { steps: AddressTranslationStep[] } {
  const steps: AddressTranslationStep[] = [];

  if (input.mode === 'paging_decimal') {
    input.logicalAddresses.forEach((la, idx) => {
      const p = Math.floor(la / input.pageSize);
      const d = la % input.pageSize;
      const tlbHit = input.tlb && input.tlb[p] !== undefined;
      const ptEntry = input.pageTable[p];
      const frame = tlbHit ? input.tlb![p] : ptEntry?.frame ?? null;
      const valid = ptEntry ? ptEntry.valid !== false : tlbHit;

      const isTrap = !valid || frame === null;
      const pa = isTrap ? 'TRAP (Page Fault / Invalid Page)' : String(frame! * input.pageSize + d);

      steps.push({
        stepIndex: steps.length,
        mode: 'paging_decimal',
        queryIndex: idx,
        title: `Translate L.A = ${la} (Page Size = ${input.pageSize})`,
        action: `p = floor(${la} / ${input.pageSize}) = ${p}, d = ${la} mod ${input.pageSize} = ${d}. ${
          tlbHit ? `TLB HIT -> f=${frame}` : `Page Table[${p}] -> ${isTrap ? 'Invalid (v=i)' : `f=${frame}`}`
        }. ${isTrap ? 'TRAP!' : `P.A = ${frame} * ${input.pageSize} + ${d} = ${pa}`}.`,
        inputLabel: `L.A = ${la}`,
        splitLeft: `p = ${p}`,
        splitRight: `d = ${d}`,
        lookupResult: isTrap ? 'Invalid / Not in Frame' : `f = ${frame}`,
        physicalAddress: pa,
        isTrap,
        tlbStatus: input.tlb ? (tlbHit ? 'HIT' : 'MISS') : 'N/A',
        susPoint: isTrap
          ? 'Valid-Invalid Bit Trap: Page is marked invalid (v=i) or outside logical address space -> OS triggers Page Fault / Addressing Trap.'
          : undefined,
        predictionPrompt: {
          question: isTrap
            ? `Does L.A=${la} produce a TRAP or a valid P.A?`
            : `Compute Physical Address (P.A) for L.A=${la}:`,
          expected: isTrap ? 'TRAP' : pa,
        },
      });
    });
  } else if (input.mode === 'paging_binary') {
    const pBits = input.mBits - input.nBits;
    input.logicalBinaries.forEach((binRaw, idx) => {
      const bin = binRaw.replace(/\s+/g, '').padStart(input.mBits, '0');
      const pBin = bin.slice(0, pBits);
      const dBin = bin.slice(pBits);
      const pDec = parseInt(pBin, 2);
      const dDec = parseInt(dBin, 2);
      const entry = input.pageTable[pBin] ?? input.pageTable[String(pDec)];
      const isTrap = !entry || entry.valid === false || entry.frameBinary === null;
      const fBin = entry?.frameBinary ?? '----';
      const paBin = isTrap ? 'TRAP' : `${fBin}${dBin}`;
      const paDec = isTrap ? 'TRAP' : String(parseInt(paBin, 2));

      steps.push({
        stepIndex: steps.length,
        mode: 'paging_binary',
        queryIndex: idx,
        title: `Binary L.A = ${bin} (m=${input.mBits}, n=${input.nBits})`,
        action: `Split high ${pBits} bits -> p = ${pBin} (dec ${pDec}), low ${input.nBits} bits -> d = ${dBin} (dec ${dDec}). Frame f = ${fBin} -> P.A = ${paBin}${
          isTrap ? '' : ` (dec ${paDec})`
        }.`,
        inputLabel: bin,
        splitLeft: `p = ${pBin} (${pDec})`,
        splitRight: `d = ${dBin} (${dDec})`,
        lookupResult: isTrap ? 'Invalid' : `f = ${fBin}`,
        physicalAddress: isTrap ? 'TRAP' : `${paBin} (${paDec})`,
        isTrap,
        susPoint:
          idx === 0
            ? `No Multiplication Needed in Binary! Just concatenate frame bits f (${fBin}) + offset bits d (${dBin}).`
            : undefined,
        predictionPrompt: {
          question: `What is the binary Physical Address (without spaces) for L.A = ${bin}?`,
          expected: paBin,
        },
      });
    });
  } else {
    input.requests.forEach((req, idx) => {
      const entry = input.segmentTable[req.seg];
      const valid = Boolean(entry) && req.offset >= 0 && req.offset < entry.limit;
      const pa = valid ? String(entry.base + req.offset) : 'TRAP (Addressing Error)';

      steps.push({
        stepIndex: steps.length,
        mode: 'segmentation',
        queryIndex: idx,
        title: `Segment Request <s=${req.seg}, d=${req.offset}>`,
        action: entry
          ? `Segment ${req.seg}: Base=${entry.base}, Limit=${entry.limit}. Check d (${req.offset}) < Limit (${entry.limit}) -> ${
              valid ? `PASS! PA = ${entry.base} + ${req.offset} = ${pa}` : `FAIL (d >= limit) -> TRAP!`
            }`
          : `Segment ${req.seg} not found in Segment Table -> TRAP!`,
        inputLabel: `<${req.seg}, ${req.offset}>`,
        splitLeft: `s = ${req.seg}`,
        splitRight: `d = ${req.offset}`,
        lookupResult: entry ? `Base=${entry.base}, Limit=${entry.limit}` : 'Missing Segment',
        physicalAddress: pa,
        isTrap: !valid,
        susPoint: !valid
          ? `Strict Inequality Trap: Offset d=${req.offset} must be STRICTLY less than Limit (${entry?.limit ?? 0}). Equal (d == limit) is STILL an Addressing Error!`
          : undefined,
        predictionPrompt: {
          question: valid ? `Compute Physical Address for <${req.seg}, ${req.offset}>:` : `Result for <${req.seg}, ${req.offset}> (enter TRAP):`,
          expected: valid ? pa : 'TRAP',
        },
      });
    });
  }

  return { steps };
}

export type PageReplacementAlgorithm = 'FIFO' | 'Optimal' | 'LRU' | 'LFU' | 'MFU';

export interface PageFrameSlot {
  page: number | null;
  loadedAt: number;
  lastUsedAt: number;
  counter: number;
}

export interface PageReplacementInput {
  algorithm: PageReplacementAlgorithm;
  frameCount: number;
  referenceString: number[];
}

export type RefScanMarker =
  | 'current'
  | 'current_repeated'
  | 'resident_active'
  | 'resident_repeated'
  | 'victim'
  | 'victim_repeated'
  | 'superseded'
  | 'future';

export interface PageReplacementTraceStep extends TraceStepBase {
  timeIndex: number;
  referencedPage: number;
  frames: PageFrameSlot[];
  isFault: boolean;
  evictedPage: number | null;
  victimReason: string;
  cumulativeFaults: number;
  cumulativeHits: number;
  refMarkers: RefScanMarker[];
  scanSummary?: string;
}

export function tracePageReplacement(input: PageReplacementInput): {
  steps: PageReplacementTraceStep[];
  totalFaults: number;
  totalHits: number;
  hitRatio: number;
} {
  const frames: PageFrameSlot[] = Array.from({ length: input.frameCount }, () => ({
    page: null,
    loadedAt: -1,
    lastUsedAt: -1,
    counter: 0,
  }));
  // Tracks all indices t where each frame's current page appeared during its current stay in memory
  const stayOccurrences: number[][] = Array.from({ length: input.frameCount }, () => []);

  const steps: PageReplacementTraceStep[] = [];
  let totalFaults = 0;
  let totalHits = 0;

  const buildMarkers = (
    t: number,
    preFrames: PageFrameSlot[],
    preOccs: number[][],
    evictedIdx: number | null,
    isHit: boolean
  ): { refMarkers: RefScanMarker[]; scanSummary?: string } => {
    const n = input.referenceString.length;
    const markers: RefScanMarker[] = Array(n).fill('future');
    let scanSummary: string | undefined;

    if (input.algorithm === 'Optimal') {
      for (let i = 0; i < t; i++) markers[i] = 'superseded';
      markers[t] = 'current';
      if (evictedIdx !== null) {
        const parts: string[] = [];
        preFrames.forEach((f, idx) => {
          if (f.page === null) return;
          const pos = input.referenceString.indexOf(f.page, t + 1);
          if (pos !== -1) {
            markers[pos] = idx === evictedIdx ? 'victim' : 'resident_repeated';
            parts.push(`Page ${f.page} (next: step ${pos})`);
          } else {
            parts.push(`Page ${f.page} (never again)`);
          }
        });
        const vic = preFrames[evictedIdx]?.page;
        scanSummary = `Optimal Forward → : ${parts.join(' | ')} → Furthest: Page ${vic} (Evict ${vic})`;
      }
      return { refMarkers: markers, scanSummary };
    }

    if (input.algorithm === 'FIFO') {
      for (let i = 0; i < t; i++) markers[i] = 'superseded';
      markers[t] = isHit ? 'current_repeated' : 'current';
      const activeFrames = evictedIdx === null ? frames : preFrames;
      const activeOccs = evictedIdx === null ? stayOccurrences : preOccs;
      const parts: string[] = [];
      activeFrames.forEach((f, idx) => {
        if (f.page === null) return;
        const occs = activeOccs[idx];
        const repeated = occs.length > 1;
        const isVictim = evictedIdx !== null && idx === evictedIdx;
        for (const pos of occs) {
          if (pos >= 0 && pos < t) {
            if (isVictim) {
              markers[pos] = repeated ? 'victim_repeated' : 'victim';
            } else {
              markers[pos] = repeated ? 'resident_repeated' : 'resident_active';
            }
          }
        }
        parts.push(`Page ${f.page} (arrived step ${f.loadedAt}${repeated ? `, repeated ×${occs.length}` : ''})`);
      });
      if (evictedIdx !== null) {
        const vic = preFrames[evictedIdx];
        const vicOccs = preOccs[evictedIdx];
        scanSummary = `FIFO Arrival ← : ${parts.join(' | ')} → Oldest: Page ${vic.page} (step ${vic.loadedAt}) → Cross out ${
          vicOccs.length > 1 ? `all ${vicOccs.length} copies of Page ${vic.page}` : `Page ${vic.page}`
        }`;
      }
      return { refMarkers: markers, scanSummary };
    }

    if (input.algorithm === 'LRU') {
      for (let i = 0; i < t; i++) markers[i] = 'superseded';
      markers[t] = 'current';
      const activeFrames = evictedIdx === null ? frames : preFrames;
      const parts: string[] = [];
      activeFrames.forEach((f, idx) => {
        if (f.page === null) return;
        const pos = f.lastUsedAt;
        if (pos >= 0 && pos < t) {
          markers[pos] = evictedIdx !== null && idx === evictedIdx ? 'victim' : 'resident_active';
        }
        parts.push(`Page ${f.page} (last used step ${pos})`);
      });
      if (evictedIdx !== null) {
        const vic = preFrames[evictedIdx];
        scanSummary = `LRU Backward ← : ${parts.join(' | ')} → Least Recent: Page ${vic.page} (step ${vic.lastUsedAt}) → Cross out & Evict Page ${vic.page}`;
      }
      return { refMarkers: markers, scanSummary };
    }

    // LFU / MFU: mark current & past as superseded
    for (let i = 0; i < t; i++) markers[i] = 'superseded';
    markers[t] = 'current';
    if (evictedIdx !== null) {
      const vic = preFrames[evictedIdx];
      const parts = preFrames.filter((f) => f.page !== null).map((f) => `C_${f.page}=${f.counter}`);
      scanSummary = `Frequency check: { ${parts.join(', ')} } → Evict ${vic.page} (C_${vic.page}=${vic.counter})`;
    }
    return { refMarkers: markers, scanSummary };
  };

  for (let t = 0; t < input.referenceString.length; t++) {
    const p = input.referenceString[t];
    const hitIdx = frames.findIndex((f) => f.page === p);

    if (hitIdx !== -1) {
      totalHits++;
      frames[hitIdx].lastUsedAt = t;
      frames[hitIdx].counter += 1;
      stayOccurrences[hitIdx].push(t);
      const { refMarkers, scanSummary } = buildMarkers(t, frames, stayOccurrences, null, true);
      steps.push({
        stepIndex: steps.length,
        timeIndex: t,
        referencedPage: p,
        frames: frames.map((f) => ({ ...f })),
        isFault: false,
        evictedPage: null,
        victimReason: `HIT in Frame ${hitIdx} (counter C_${p}=${frames[hitIdx].counter})`,
        cumulativeFaults: totalFaults,
        cumulativeHits: totalHits,
        refMarkers,
        scanSummary,
        title: `t=${t}: Reference Page ${p} -> HIT`,
        action: `Page ${p} already resident in Frame ${hitIdx}. Counter increments to ${frames[hitIdx].counter}; lastUsed=${t}.`,
      });
      continue;
    }

    totalFaults++;
    const preFrames = frames.map((f) => ({ ...f }));
    const preOccs = stayOccurrences.map((arr) => [...arr]);
    const emptyIdx = frames.findIndex((f) => f.page === null);
    let targetIdx = emptyIdx;
    let evictedPage: number | null = null;
    let victimReason = '';

    if (emptyIdx !== -1) {
      victimReason = `Placed in empty Frame ${emptyIdx}`;
    } else {
      // Choose victim according to exact CPCS 361 convention
      if (input.algorithm === 'FIFO') {
        targetIdx = frames.reduce((best, f, idx) => (f.loadedAt < frames[best].loadedAt ? idx : best), 0);
        victimReason = `Oldest arrival t=${frames[targetIdx].loadedAt}`;
      } else if (input.algorithm === 'LRU') {
        targetIdx = frames.reduce((best, f, idx) => (f.lastUsedAt < frames[best].lastUsedAt ? idx : best), 0);
        victimReason = `Least recently used at t=${frames[targetIdx].lastUsedAt}`;
      } else if (input.algorithm === 'Optimal') {
        const nextUse = (page: number): number => {
          const pos = input.referenceString.indexOf(page, t + 1);
          return pos === -1 ? Number.MAX_SAFE_INTEGER : pos;
        };
        targetIdx = frames.reduce((best, f, idx) => {
          const nb = nextUse(frames[best].page!);
          const ni = nextUse(f.page!);
          if (ni !== nb) return ni > nb ? idx : best;
          return f.loadedAt < frames[best].loadedAt ? idx : best;
        }, 0);
        const nu = nextUse(frames[targetIdx].page!);
        victimReason = nu === Number.MAX_SAFE_INTEGER ? 'Never used again (FIFO tie-break)' : `Furthest future use at t=${nu}`;
      } else if (input.algorithm === 'LFU') {
        targetIdx = frames.reduce((best, f, idx) => {
          if (f.counter !== frames[best].counter) return f.counter < frames[best].counter ? idx : best;
          return f.loadedAt < frames[best].loadedAt ? idx : best;
        }, 0);
        victimReason = `Lowest counter C_${frames[targetIdx].page}=${frames[targetIdx].counter} (tie-break: FIFO)`;
      } else {
        // MFU
        targetIdx = frames.reduce((best, f, idx) => {
          if (f.counter !== frames[best].counter) return f.counter > frames[best].counter ? idx : best;
          return f.loadedAt < frames[best].loadedAt ? idx : best;
        }, 0);
        victimReason = `Highest counter C_${frames[targetIdx].page}=${frames[targetIdx].counter} (tie-break: FIFO)`;
      }
      evictedPage = frames[targetIdx].page;
    }

    frames[targetIdx] = {
      page: p,
      loadedAt: t,
      lastUsedAt: t,
      counter: 1,
    };
    stayOccurrences[targetIdx] = [t];

    const { refMarkers, scanSummary } = buildMarkers(t, preFrames, preOccs, evictedPage !== null ? targetIdx : null, false);
    const isCounterAlgo = input.algorithm === 'LFU' || input.algorithm === 'MFU';
    steps.push({
      stepIndex: steps.length,
      timeIndex: t,
      referencedPage: p,
      frames: frames.map((f) => ({ ...f })),
      isFault: true,
      evictedPage,
      victimReason,
      cumulativeFaults: totalFaults,
      cumulativeHits: totalHits,
      refMarkers,
      scanSummary,
      title: `t=${t}: Reference Page ${p} -> PAGE FAULT (#${totalFaults})`,
      action:
        evictedPage !== null
          ? `Evict Page ${evictedPage} (${victimReason}). Load Page ${p} into Frame ${targetIdx}${
              isCounterAlgo ? ` with reset C_${p}=1.` : '.'
            }`
          : `Empty Frame ${targetIdx} available. Load Page ${p}${isCounterAlgo ? ` (C_${p}=1).` : '.'}`,
      susPoint:
        isCounterAlgo && evictedPage !== null
          ? 'Counting Trap (LFU/MFU): Evicted page counter resets to 0! Ties in frequency are broken strictly by FIFO arrival time.'
          : undefined,
      predictionPrompt:
        evictedPage !== null
          ? {
              question: `At t=${t} (incoming ${p}), which victim page is evicted?`,
              expected: String(evictedPage),
              hint: victimReason,
            }
          : undefined,
    });
  }

  return {
    steps,
    totalFaults,
    totalHits,
    hitRatio: input.referenceString.length > 0 ? totalHits / input.referenceString.length : 0,
  };
}

// ============================================================================
// CHAPTER 19: MASS STORAGE / DISK SCHEDULING
// ============================================================================

export type DiskAlgorithm = 'FCFS' | 'SSTF' | 'SCAN' | 'CSCAN' | 'LOOK' | 'CLOOK';

export interface DiskInput {
  algorithm: DiskAlgorithm;
  maxCylinder: number; // e.g., 199 (0..199) or 4999 (0..4999)
  head: number;
  prevHead?: number;
  direction?: 'UP' | 'DOWN';
  queue: number[];
}

export interface DiskMoveSegment {
  from: number;
  to: number;
  distance: number;
  isBoundary?: boolean;
  isWrapReturn?: boolean;
}

export interface DiskTraceStep extends TraceStepBase {
  currentHead: number;
  pathSoFar: number[];
  segments: DiskMoveSegment[];
  activeSeekSoFar: number;
  totalWithWrapSoFar: number;
  remainingQueue: number[];
}

export function traceDiskScheduling(input: DiskInput): {
  steps: DiskTraceStep[];
  activeSeek: number;
  totalWithWrap: number;
  order: number[];
} {
  const dir: 'UP' | 'DOWN' =
    input.direction ?? (input.prevHead !== undefined ? (input.head >= input.prevHead ? 'UP' : 'DOWN') : 'UP');

  const itinerary: Array<{ target: number; isBoundary?: boolean; isWrapReturn?: boolean }> = [];
  const pending = [...input.queue];

  if (input.algorithm === 'FCFS') {
    for (const q of pending) itinerary.push({ target: q });
  } else if (input.algorithm === 'SSTF') {
    let cur = input.head;
    const rem = [...pending];
    while (rem.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < rem.length; i++) {
        if (Math.abs(rem[i] - cur) < Math.abs(rem[bestIdx] - cur)) bestIdx = i;
      }
      const next = rem.splice(bestIdx, 1)[0];
      itinerary.push({ target: next });
      cur = next;
    }
  } else {
    const lower = pending.filter((q) => q < input.head).sort((a, b) => a - b);
    const higher = pending.filter((q) => q >= input.head).sort((a, b) => a - b);

    if (input.algorithm === 'SCAN') {
      if (dir === 'UP') {
        for (const q of higher) itinerary.push({ target: q });
        if (lower.length > 0) {
          itinerary.push({ target: input.maxCylinder, isBoundary: true });
          for (const q of [...lower].reverse()) itinerary.push({ target: q });
        }
      } else {
        for (const q of [...lower].reverse()) itinerary.push({ target: q });
        if (higher.length > 0) {
          itinerary.push({ target: 0, isBoundary: true });
          for (const q of higher) itinerary.push({ target: q });
        }
      }
    } else if (input.algorithm === 'LOOK') {
      if (dir === 'UP') {
        for (const q of higher) itinerary.push({ target: q });
        for (const q of [...lower].reverse()) itinerary.push({ target: q });
      } else {
        for (const q of [...lower].reverse()) itinerary.push({ target: q });
        for (const q of higher) itinerary.push({ target: q });
      }
    } else if (input.algorithm === 'CSCAN') {
      if (dir === 'UP') {
        for (const q of higher) itinerary.push({ target: q });
        if (lower.length > 0) {
          itinerary.push({ target: input.maxCylinder, isBoundary: true });
          itinerary.push({ target: 0, isBoundary: true, isWrapReturn: true });
          for (const q of lower) itinerary.push({ target: q });
        }
      } else {
        for (const q of [...lower].reverse()) itinerary.push({ target: q });
        if (higher.length > 0) {
          itinerary.push({ target: 0, isBoundary: true });
          itinerary.push({ target: input.maxCylinder, isBoundary: true, isWrapReturn: true });
          for (const q of [...higher].reverse()) itinerary.push({ target: q });
        }
      }
    } else if (input.algorithm === 'CLOOK') {
      if (dir === 'UP') {
        for (const q of higher) itinerary.push({ target: q });
        if (lower.length > 0) {
          const wrapTarget = lower[0];
          itinerary.push({ target: wrapTarget, isWrapReturn: true });
          for (let i = 1; i < lower.length; i++) itinerary.push({ target: lower[i] });
        }
      } else {
        for (const q of [...lower].reverse()) itinerary.push({ target: q });
        if (higher.length > 0) {
          const revHigh = [...higher].reverse();
          itinerary.push({ target: revHigh[0], isWrapReturn: true });
          for (let i = 1; i < revHigh.length; i++) itinerary.push({ target: revHigh[i] });
        }
      }
    }
  }

  const steps: DiskTraceStep[] = [];
  const pathSoFar = [input.head];
  const segments: DiskMoveSegment[] = [];
  const servedSet = new Set<number>();
  let currentHead = input.head;
  let activeSeek = 0;
  let totalWithWrap = 0;

  steps.push({
    stepIndex: 0,
    currentHead,
    pathSoFar: [...pathSoFar],
    segments: [],
    activeSeekSoFar: 0,
    totalWithWrapSoFar: 0,
    remainingQueue: [...input.queue],
    title: `Initial Head Position = ${input.head}`,
    action: `Disk Range: 0..${input.maxCylinder}. Direction: ${dir}${
      input.prevHead !== undefined ? ` (prev=${input.prevHead} -> head=${input.head})` : ''
    }. Queue: [${input.queue.join(', ')}].`,
    susPoint:
      input.prevHead !== undefined
        ? `Direction Trap: Previous cylinder was ${input.prevHead} and current head is ${input.head}, so arm is currently moving ${dir}!`
        : undefined,
  });

  for (const stop of itinerary) {
    const dist = Math.abs(stop.target - currentHead);
    const seg: DiskMoveSegment = {
      from: currentHead,
      to: stop.target,
      distance: dist,
      isBoundary: stop.isBoundary,
      isWrapReturn: stop.isWrapReturn,
    };
    segments.push(seg);
    totalWithWrap += dist;
    if (!stop.isWrapReturn) activeSeek += dist;

    if (!stop.isBoundary) servedSet.add(stop.target);
    currentHead = stop.target;
    pathSoFar.push(stop.target);

    const remaining = input.queue.filter((q) => !servedSet.has(q));
    steps.push({
      stepIndex: steps.length,
      currentHead,
      pathSoFar: [...pathSoFar],
      segments: segments.map((s) => ({ ...s })),
      activeSeekSoFar: activeSeek,
      totalWithWrapSoFar: totalWithWrap,
      remainingQueue: remaining,
      title: stop.isWrapReturn
        ? `Return Jump -> Cylinder ${stop.target} (Not Counted)`
        : stop.isBoundary
        ? `Touch Disk End -> Cylinder ${stop.target} (+${dist})`
        : `Move ${seg.from} -> ${stop.target} (+${dist} cylinders)`,
      action: stop.isWrapReturn
        ? `Head returns from ${seg.from} to ${stop.target} without servicing requests. Return jump is NOT counted in Total Seek Time (stays ${activeSeek}).`
        : `${input.algorithm} visits cylinder ${stop.target}. Step Seek = ${dist} | Total Seek Time = ${activeSeek}.`,
      susPoint: stop.isWrapReturn
        ? `Dr. Asaad Convention: The return jump (${seg.from} → ${stop.target}) is NOT counted in C-SCAN / C-LOOK Total Seek Time.`
        : stop.isBoundary
        ? `SCAN / C-SCAN Rule: Head travels all the way to the disk boundary (${stop.target}) even if no request sits there.`
        : undefined,
      predictionPrompt: !stop.isBoundary
        ? {
            question: `From cylinder ${seg.from}, what is the NEXT cylinder visited by ${input.algorithm}?`,
            expected: String(stop.target),
          }
        : undefined,
    });
  }

  return {
    steps,
    activeSeek,
    totalWithWrap,
    order: pathSoFar,
  };
}

// ============================================================================
// PRACTICE MODE GRADERS (NO MCQS — TABLE & NUMERIC CELL DIAGNOSTICS)
// ============================================================================

export function checkAnswerValue(userInput: string, expected: string, accept: string[] = []): boolean {
  const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
  const u = norm(userInput);
  if (!u) return false;
  if (u === norm(expected)) return true;
  if (accept.some((a) => u === norm(a))) return true;
  const uNum = Number(userInput.trim());
  const eNum = Number(expected.trim());
  if (!Number.isNaN(uNum) && !Number.isNaN(eNum) && userInput.trim() !== '' && Math.abs(uNum - eNum) < 0.05) {
    return true;
  }
  return false;
}
