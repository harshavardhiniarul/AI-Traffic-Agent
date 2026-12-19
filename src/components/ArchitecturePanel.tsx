import { OBJECT_CLASS_CATALOG, SYSTEM_DISCLAIMERS } from '../config/trafficConfig';

const NEXT_MODULES = [
  {
    number: 'Module 2 (Completed)',
    title: 'Simulation Engine & Incident History',
    scope: 'Continuous traffic scenario playback, schematic corridor view, live Recharts density/risk trend, cooldown-debounced incident log in localStorage, and CSV/JSON exports.',
  },
  {
    number: 'Module 3 (Completed)',
    title: 'Interactive Command Map (Leaflet / OSM)',
    scope: 'Interactive OpenStreetMap junction markers, dynamic emergency approach corridor routes, risk filtering, and manual police clearance status coordination.',
  },
  {
    number: 'Module 4 (Completed)',
    title: 'Live Webcam & Video Analysis',
    scope: 'Prerecorded video/image upload and live webcam capture sent to Express server-side Gemini Vision (/api/analyze-frame) with real bounding boxes, ROI overlay, nearest-centroid tracking, and clear VIDEO/WEBCAM vs SIMULATED tagging.',
  },
];

export function ArchitecturePanel() {
  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          Module 1 Architecture & Honest Limitations
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Module 1 builds the configurable, explainable decision-support core so later simulation, map, and camera modules feed one consistent data contract.
        </p>

        <div className="mt-5 overflow-x-auto bg-slate-50 border border-slate-200 rounded-lg p-4">
          <pre className="font-mono text-xs text-slate-800 leading-relaxed whitespace-pre">
{`TrafficSnapshot (VIDEO | WEBCAM | SIMULATED)
        │
        ▼
analyzeTrafficDensity(snapshot, config)
  • weighted PCU count + ROI occupancy + queue + slowdown
  • returns Low | Moderate | Heavy | Severe
        │
        ▼
ruleBasedRiskEvaluator.evaluate(snapshot, density, config)
  • pluggable RiskEvaluator interface (ML-ready)
  • temporal frame debouncing (reduces false alarms)
  • primary priority: Ambulance / Fire Engine corridor
        │
        ▼
evaluateTrafficDecision(snapshot, config)
  • alert message + factor-by-factor explanation
  • ordered traffic police recommendations
  • explicit source tag + safety disclaimers`}
          </pre>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Target Object Classes & Detection Readiness
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Distinguishes classes supported by standard COCO pretrained YOLO weights from emergency vehicle classes requiring custom weights or tagged simulation.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5 whitespace-nowrap">Object Class</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Pretrained COCO</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Density Weight</th>
                <th className="py-2.5 px-5">Role & Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {OBJECT_CLASS_CATALOG.map((item) => (
                <tr key={item.key}>
                  <td className="py-3 px-5 font-medium text-slate-900 whitespace-nowrap">
                    {item.label}
                  </td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap">
                    <span
                      className={
                        item.cocoSupported ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'
                      }
                    >
                      {item.cocoSupported ? 'Yes' : 'No (Sim / Custom)'}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {item.weight.toFixed(1)} PCU
                  </td>
                  <td className="py-3 px-5 text-slate-600">{item.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-2 border-b border-slate-200">
            Safety, Governance & Limitations
          </h2>
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong className="text-slate-900">Human-in-the-Loop:</strong>{' '}
            {SYSTEM_DISCLAIMERS.humanAuthority}
          </p>
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong className="text-slate-900">Uncalibrated Camera:</strong>{' '}
            {SYSTEM_DISCLAIMERS.uncalibratedCamera}
          </p>
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong className="text-slate-900">Emergency Vehicles:</strong>{' '}
            {SYSTEM_DISCLAIMERS.emergencyDetection}
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-2 border-b border-slate-200">
            Upcoming Modules
          </h2>
          <div className="divide-y divide-slate-200 mt-1">
            {NEXT_MODULES.map((mod) => (
              <div key={mod.number} className="py-3 first:pt-2 last:pb-0">
                <p className="text-xs font-mono text-slate-500">{mod.number}</p>
                <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                  {mod.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{mod.scope}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
