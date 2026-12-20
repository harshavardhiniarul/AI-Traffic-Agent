import { OBJECT_CLASS_CATALOG, SYSTEM_DISCLAIMERS } from '../config/trafficConfig';

const PRIORITY_TIERS = [
  {
    tier: 'P1',
    title: 'Critical Emergency Vehicles',
    classes: 'Ambulance, Fire Engine',
    rationale: 'Cleared immediately ahead of all other traffic to protect life-safety response time.',
  },
  {
    tier: 'P2',
    title: 'Vulnerable Road Users',
    classes: 'Pedestrians, Motorcycles, Bicycles',
    rationale: 'Prioritized over enclosed vehicles whenever crossing or lateral conflicts appear.',
  },
  {
    tier: 'P3',
    title: 'Heavy / High-Impact Vehicles',
    classes: 'Public Bus, Cargo Truck',
    rationale: 'Granted extra braking space and controlled movement due to passenger load and mass.',
  },
  {
    tier: 'P4',
    title: 'Standard Passenger Traffic',
    classes: 'Cars & Solo Vehicles',
    rationale: 'Held or diverted manually when higher-priority tiers need corridor space.',
  },
];

export function ArchitecturePanel() {
  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          System Guide & Processing Pipeline
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Every decision shown in the app originates from an uploaded traffic video, road photo, or live webcam frame analyzed on the server.
        </p>

        <div className="mt-5 overflow-x-auto bg-slate-50 border border-slate-200 rounded-lg p-4">
          <pre className="font-mono text-xs text-slate-800 leading-relaxed whitespace-pre">
{`Uploaded Video / Image or Webcam Frame (VIDEO | WEBCAM)
        │
        ▼
POST /api/analyze-frame  (authenticated officer session)
  • detects 8 traffic classes with bounding boxes & risk indicators
        │
        ▼
Frame Adapter & Nearest-Centroid Tracker
  • aggregates class counts & tracks motion across analyzed frames
        │
        ▼
Density Analyzer & Rule-Based Risk Engine
  • weighted PCU count + ROI occupancy + queue + slowdown
  • temporal persistence debouncing to suppress single-frame flicker
        │
        ▼
Vehicle Priority Ranking (P1 → P4) & Explainable Actions
  • ordered officer recommendations, corridor map sync & incident log`}
          </pre>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Detected Object Classes & Priority Weights
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Passenger Car Units (PCU) quantify each class’s road-space footprint separately from its life-safety priority tier.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5 whitespace-nowrap">Object Class</th>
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
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-2 border-b border-slate-200">
            Priority Hierarchy (P1 → P4)
          </h2>
          <div className="divide-y divide-slate-200 mt-1">
            {PRIORITY_TIERS.map((mod) => (
              <div key={mod.tier} className="py-3 first:pt-2 last:pb-0">
                <p className="text-xs font-mono font-semibold text-slate-900">
                  {mod.tier} · {mod.title}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">{mod.classes}</p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{mod.rationale}</p>
              </div>
            ))}
          </div>
        </section>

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
            <strong className="text-slate-900">Privacy & Auth:</strong>{' '}
            Video analysis endpoints require an authenticated officer session. Passwords are stored salted and hashed on the server with signed HTTP-only session cookies.
          </p>
        </section>
      </div>
    </div>
  );
}
