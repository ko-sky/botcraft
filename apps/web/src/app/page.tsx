import { MODUBOT_APP_NAME, MODUBOT_MVP_NAME } from "@modubot/shared";

import { ApiStatus } from "../components/ApiStatus";
import { MissionRuntimeLab } from "../components/MissionRuntimeLab";
import { domainBaseline, formatDistanceMeters } from "../lib/domain-baseline";

export default function HomePage() {
  const { robot, intent } = domainBaseline;

  return (
    <div className="lab-shell">
      <header className="lab-header">
        <div>
          <h1 className="lab-header__title">{MODUBOT_APP_NAME}</h1>
          <p className="lab-header__subtitle">{MODUBOT_MVP_NAME} — Runtime Lab</p>
        </div>
        <ApiStatus />
      </header>

      <main className="lab-main lab-main--runtime">
        <MissionRuntimeLab />

        <details className="panel panel--readiness">
          <summary className="panel__title panel__title--summary">Platform readiness</summary>
          <div className="readiness-grid">
            <div>
              <p className="panel__label">Robot</p>
              <p className="panel__body">
                {robot.name} (<span className="mono-inline">{robot.robotId}</span>)
              </p>
            </div>
            <div>
              <p className="panel__label">Default mission target</p>
              <p className="panel__body">{formatDistanceMeters(intent.distanceMeters)}</p>
            </div>
            <div>
              <p className="panel__label">Product API</p>
              <p className="panel__body mono-inline">POST /mission/run</p>
              <p className="panel__body mono-inline">POST /training/run</p>
            </div>
            <div>
              <p className="panel__label">Instruction updates</p>
              <p className="panel__body">
                Training applies bounded patches via heuristic optimizer (default) or optional local
                AI controller through the API. Best known instruction is selected by simulation
                result.
              </p>
            </div>
            <div>
              <p className="panel__label">Execution boundary</p>
              <p className="panel__body">
                API only — web does not run compiler or simulation locally.
              </p>
            </div>
          </div>
        </details>
      </main>
    </div>
  );
}
