"""Pydantic models aligned with @modubot/training localAi boundary (Stream A)."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

PolicyHeadId = Literal["motor_duration_v1"]
ProposalOutcome = Literal["proposal", "no_proposal", "error"]
PatchField = Literal["durationMs", "speed"]
DistanceDeviation = Literal["undershoot", "overshoot", "on_target"]
MissionStatus = Literal["success", "failed"]
ValidationState = Literal["pending", "validated", "rejected"]
PatchStatus = Literal["patched", "no_patch", "rejected"]
PatchSource = Literal[
    "initial_compiler", "heuristic_optimizer", "manual_correction", "ai_controller"
]


class InstructionPatchChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    moduleId: str = Field(min_length=1)
    commandIndex: int | None = Field(default=None, ge=0)
    field: PatchField
    previousValue: float
    nextValue: float
    scaleFactor: float | None = Field(default=None, gt=0)


class LocalAiControllerProposal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    outcome: ProposalOutcome
    policyHeadId: PolicyHeadId
    patchSource: Literal["ai_controller"]
    strategyId: str = Field(min_length=1)
    confidence: float = Field(ge=0, le=1)
    rationale: str = Field(min_length=1)
    changes: list[InstructionPatchChange]
    controllerVersion: str | None = Field(default=None, min_length=1)
    requestId: str | None = Field(default=None, min_length=1)


class ModuleScript(BaseModel):
    scriptId: str
    robotId: str
    version: str | None = None
    commands: list[dict[str, Any]]


class InstructionCandidate(BaseModel):
    script: ModuleScript
    versionLabel: str = Field(min_length=1)
    validationState: ValidationState


class SimulationOutcomeRef(BaseModel):
    runId: str = Field(min_length=1)
    runIndex: int = Field(ge=0)
    missionStatus: MissionStatus
    actualDistanceMeters: float = Field(ge=0)
    errorMeters: float
    absoluteDistanceErrorMeters: float = Field(ge=0)


class TrainingScore(BaseModel):
    value: float
    success: bool
    absoluteDistanceErrorMeters: float = Field(ge=0)
    signedDistanceErrorMeters: float
    distanceDeviation: DistanceDeviation
    batteryUsedWh: float = Field(ge=0)
    durationMs: float = Field(ge=0)


class TrainingMetrics(BaseModel):
    missionStatus: MissionStatus
    targetDistanceMeters: float = Field(gt=0)
    toleranceMeters: float = Field(ge=0)
    actualDistanceMeters: float = Field(ge=0)
    errorMeters: float
    absoluteDistanceErrorMeters: float = Field(ge=0)
    distanceDeviation: DistanceDeviation
    durationMs: float = Field(ge=0)
    batteryUsedWh: float = Field(ge=0)
    telemetrySampleCount: int = Field(ge=0)
    reason: str | None = None


class TrainingTelemetrySummary(BaseModel):
    sampleCount: int = Field(ge=0)
    durationMs: float = Field(ge=0)
    finalDistanceMeters: float = Field(ge=0)
    finalVelocityMps: float = Field(ge=0)
    finalBatteryRemainingWh: float = Field(ge=0)


class LocalAiLatestRunContext(BaseModel):
    runId: str = Field(min_length=1)
    runIndex: int = Field(ge=0)
    metrics: TrainingMetrics
    score: TrainingScore
    telemetrySummary: TrainingTelemetrySummary


class InstructionPatch(BaseModel):
    source: PatchSource
    strategyId: str = Field(min_length=1)
    status: PatchStatus
    validationState: ValidationState
    rationale: str = Field(min_length=1)
    changes: list[InstructionPatchChange]


class InstructionVersion(BaseModel):
    versionId: str = Field(min_length=1)
    versionLabel: str = Field(min_length=1)
    runIndex: int = Field(ge=0)
    candidate: InstructionCandidate
    simulationOutcome: SimulationOutcomeRef
    score: TrainingScore


class BestKnownInstruction(BaseModel):
    candidate: InstructionCandidate
    selectedRunId: str = Field(min_length=1)
    runIndex: int = Field(ge=0)
    selectionReason: str = Field(min_length=1)
    simulationOutcome: SimulationOutcomeRef


class InstructionSessionView(BaseModel):
    initialCandidate: InstructionCandidate
    versions: list[InstructionVersion] = Field(min_length=1)
    bestKnown: BestKnownInstruction | None = None


class DriveDistanceMissionIntent(BaseModel):
    type: Literal["drive_distance"]
    direction: Literal["forward", "backward"]
    distanceMeters: float = Field(gt=0)
    toleranceMeters: float = Field(ge=0)


class RobotModule(BaseModel):
    moduleId: str
    type: str


class RobotDefinition(BaseModel):
    robotId: str = Field(min_length=1)
    name: str = Field(min_length=1)
    modules: list[dict[str, Any]] = Field(min_length=1)
    physics: dict[str, Any]


class LocalAiModuleCapabilityRef(BaseModel):
    moduleId: str = Field(min_length=1)
    moduleType: str = Field(min_length=1)
    patchableFields: list[str] = Field(min_length=1)


class LocalAiObservationRef(BaseModel):
    moduleId: str = Field(min_length=1)
    observationType: str = Field(min_length=1)
    payload: dict[str, Any] | None = None


class LocalAiControllerContext(BaseModel):
    sessionId: str = Field(min_length=1)
    sourceText: str = Field(min_length=1)
    robot: RobotDefinition
    mission: DriveDistanceMissionIntent
    currentCandidate: InstructionCandidate
    instructionSession: InstructionSessionView
    appliedPatches: list[InstructionPatch]
    latestRun: LocalAiLatestRunContext
    patchSequence: int = Field(ge=0)
    activePolicyHead: PolicyHeadId
    moduleCapabilities: list[LocalAiModuleCapabilityRef] = Field(min_length=1)
    observations: list[LocalAiObservationRef] | None = None


class SuggestPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    context: LocalAiControllerContext
    requestId: str | None = Field(default=None, min_length=1)


class SuggestPatchResponse(BaseModel):
    proposal: LocalAiControllerProposal


class PolicyHeadMetadata(BaseModel):
    id: PolicyHeadId
    description: str
    patchableFields: list[str]
    status: Literal["stub", "trainable", "active"]


class ControllerMetadata(BaseModel):
    service: Literal["modubot-controller"]
    version: str
    strategyId: str
    trainingMode: str
    runtime: Literal["cpu"]
    gpuRequired: Literal[False]
    externalModels: Literal[False]
    policyVersion: int = Field(ge=0)
    trainingSteps: int = Field(ge=0)
    checkpointLoaded: bool
    policyHeads: list[PolicyHeadMetadata]
    endpoints: dict[str, str]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: Literal["modubot-controller"]
    version: str
    trainingMode: str


class TrainUpdateExperience(BaseModel):
    sessionId: str = Field(min_length=1)
    runId: str = Field(min_length=1)
    reward: float
    policyHeadId: PolicyHeadId = "motor_duration_v1"
    featureVector: list[float] | None = None
    heuristicScaleHint: float | None = Field(default=None, gt=0)
    proposedScale: float | None = Field(default=None, gt=0)


class TrainUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    experiences: list[TrainUpdateExperience] = Field(min_length=1)


class TrainUpdateResponse(BaseModel):
    status: Literal["accepted", "accepted_stub"]
    message: str
    policyHeadId: PolicyHeadId
    weightsUpdated: bool
    experienceCount: int = Field(ge=1)
    policyVersion: int = Field(ge=0)
    trainingSteps: int = Field(ge=0)
