import { useState } from 'react';
import { CheckCircle2, Play, XCircle } from 'lucide-react';
import { TestCaseResult } from '../types/traffic';

interface TestRunnerPanelProps {
  results: TestCaseResult[];
  lastRunAt: string | null;
  onRunTests: () => void;
}

type FilterMode = 'ALL' | 'PASSED' | 'FAILED';

export function TestRunnerPanel({
  results,
  lastRunAt,
  onRunTests,
}: TestRunnerPanelProps) {
  const [filter, setFilter] = useState<FilterMode>('ALL');

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const totalDuration = results
    .reduce((acc, r) => acc + r.durationMs, 0)
    .toFixed(2);

  const visibleResults = results.filter((r) => {
    if (filter === 'PASSED') return r.passed;
    if (filter === 'FAILED') return !r.passed;
    return true;
  });

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Module 1 Automated Test Suite
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Runs real assertions directly against the counting, density classification, risk scoring, frame debouncing, emergency priority, and explainability functions.
            </p>
          </div>
          <button
            type="button"
            onClick={onRunTests}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Run All Tests
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
          <div>
            <p className="text-xs text-slate-500">Total Cases</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {results.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Passed</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-700">
              {passedCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Failed</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-700">
              {failedCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Execution Time</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {results.length > 0 ? `${totalDuration} ms` : '—'}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'PASSED', 'FAILED'] as FilterMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === mode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'ALL'
                  ? `All (${results.length})`
                  : mode === 'PASSED'
                  ? `Passed (${passedCount})`
                  : `Failed (${failedCount})`}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {lastRunAt ? `Last run: ${lastRunAt}` : 'Not run yet'}
          </span>
        </div>

        {results.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">
              Click <strong>Run All Tests</strong> to execute the live assertion suite.
            </p>
          </div>
        ) : visibleResults.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">No test cases match this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-5 whitespace-nowrap">Result</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Group</th>
                  <th className="py-2.5 px-4">Test Case</th>
                  <th className="py-2.5 px-4">Expected</th>
                  <th className="py-2.5 px-4">Actual</th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {visibleResults.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono font-semibold ${
                          row.passed ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {row.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        {row.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {row.group}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{row.name}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{row.expected}</td>
                    <td className="py-3 px-4 font-mono text-slate-900">{row.actual}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {row.durationMs.toFixed(2)} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
