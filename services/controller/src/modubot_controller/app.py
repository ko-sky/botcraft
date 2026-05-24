from fastapi import FastAPI, HTTPException

from modubot_controller.config import (
    CONTROLLER_VERSION,
    DEFAULT_POLICY_HEAD_ID,
    DEV_RESET_ENABLED,
    EXPERIENCE_LOG_ENABLED,
    STRATEGY_ID,
    TRAINING_MODE,
)
from modubot_controller.models import (
    ControllerMetadata,
    HealthResponse,
    LastTrainUpdateSummary,
    LearningResetResponse,
    LearningStatusResponse,
    PolicyHeadMetadata,
    SuggestPatchRequest,
    SuggestPatchResponse,
    TrainUpdateRequest,
    TrainUpdateResponse,
)
from modubot_controller.policy.snapshot import (
    build_policy_learning_snapshot,
    is_baseline_policy,
    verify_inference_read_only,
)
from modubot_controller.policy.store import get_policy_store, suggest_with_policy

app = FastAPI(
    title="ModuBot Local AI Controller",
    description=(
        "Optional local module-aware instruction patch controller (EPIC-08). "
        "Proposes bounded patches only — never executes robot commands."
    ),
    version=CONTROLLER_VERSION,
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    store = get_policy_store()
    return HealthResponse(
        status="ok",
        service="modubot-controller",
        version=CONTROLLER_VERSION,
        trainingMode=store.get_metadata().mode,
    )


@app.get("/metadata", response_model=ControllerMetadata)
def metadata() -> ControllerMetadata:
    store = get_policy_store()
    meta = store.get_metadata()

    return ControllerMetadata(
        service="modubot-controller",
        version=CONTROLLER_VERSION,
        strategyId=STRATEGY_ID,
        trainingMode=meta.mode,
        runtime="cpu",
        gpuRequired=False,
        externalModels=False,
        policyVersion=meta.policy_version,
        trainingSteps=meta.training_steps,
        checkpointLoaded=meta.checkpoint_loaded,
        isBaseline=is_baseline_policy(meta),
        checkpointId=meta.checkpoint_id,
        checkpointPath=meta.checkpoint_path,
        updateCount=meta.update_count,
        totalExperienceCount=meta.total_experience_count,
        lastUpdatedAt=meta.last_updated_at,
        lastRewardMean=meta.last_reward_mean,
        lastLossValue=meta.last_loss_value,
        activePolicyHeadId=meta.active_policy_head_id,  # type: ignore[arg-type]
        policyHeads=[
            PolicyHeadMetadata(
                id=DEFAULT_POLICY_HEAD_ID,
                description="Motor duration head — first module-aware policy head (trainable baseline)",
                patchableFields=["durationMs", "speed"],
                status="trainable",
            )
        ],
        endpoints={
            "health": "GET /health",
            "metadata": "GET /metadata",
            "learningStatus": "GET /learning/status",
            **({"learningReset": "POST /learning/reset"} if DEV_RESET_ENABLED else {}),
            "suggest": "POST /suggest",
            "train": "POST /train",
        },
    )


def _parse_last_train_update(raw: dict | None) -> LastTrainUpdateSummary | None:
    if raw is None:
        return None

    try:
        return LastTrainUpdateSummary.model_validate(raw)
    except Exception:
        return None


def _resolve_last_accepted_scale(last_raw: dict | None) -> float | None:
    if last_raw is None or not last_raw.get("updateApplied"):
        return None

    experiences = last_raw.get("experiences")
    if not isinstance(experiences, list):
        return None

    accepted_scale: float | None = None
    for row in experiences:
        if not isinstance(row, dict):
            continue

        candidate = row.get("proposedScale")
        if candidate is None:
            candidate = row.get("heuristicScaleHint")

        if isinstance(candidate, (int, float)) and candidate > 0:
            accepted_scale = float(candidate)

    return accepted_scale


@app.get("/learning/status", response_model=LearningStatusResponse)
def learning_status() -> LearningStatusResponse:
    store = get_policy_store()
    meta = store.get_metadata()
    last_raw = store.experience_log.read_last_entry()

    return LearningStatusResponse(
        policyVersion=meta.policy_version,
        updateCount=meta.update_count,
        trainingSteps=meta.training_steps,
        totalExperienceCount=meta.total_experience_count,
        lastRewardMean=meta.last_reward_mean,
        lastLossValue=meta.last_loss_value,
        lastAcceptedScale=_resolve_last_accepted_scale(last_raw),
        lastUpdatedAt=meta.last_updated_at,
        checkpointId=meta.checkpoint_id,
        checkpointLoaded=meta.checkpoint_loaded,
        isBaseline=is_baseline_policy(meta),
        activePolicyHeadId=meta.active_policy_head_id,  # type: ignore[arg-type]
        experienceLogEnabled=EXPERIENCE_LOG_ENABLED,
        experienceLogPath=str(store.experience_log.log_path),
        experienceLogEntryCount=store.experience_log.entry_count(),
        lastTrainUpdate=_parse_last_train_update(last_raw),
    )


@app.post("/learning/reset", response_model=LearningResetResponse)
def learning_reset() -> LearningResetResponse:
    if not DEV_RESET_ENABLED:
        raise HTTPException(status_code=404, detail="Not found")

    store = get_policy_store()
    before_version = store.get_metadata().policy_version
    metadata, archive_path = store.reset_to_baseline(archive=True)

    return LearningResetResponse(
        message=(
            f"Policy reset to baseline (was v{before_version}, now v{metadata.policy_version})."
        ),
        policyVersion=metadata.policy_version,
        checkpointId=metadata.checkpoint_id,
        updateCount=metadata.update_count,
        trainingSteps=metadata.training_steps,
        totalExperienceCount=metadata.total_experience_count,
        checkpointArchived=archive_path is not None,
        archivePath=archive_path,
        experienceLogPreserved=True,
        experienceLogEntryCount=store.experience_log.entry_count(),
    )


@app.post("/suggest", response_model=SuggestPatchResponse)
def suggest_patch(body: SuggestPatchRequest) -> SuggestPatchResponse:
    store = get_policy_store()
    meta_before = store.get_metadata()
    proposal = suggest_with_policy(body.context, store, request_id=body.requestId)
    meta_after = store.get_metadata()

    if not verify_inference_read_only(meta_before, meta_after):
        raise HTTPException(
            status_code=500,
            detail="Internal error: /suggest mutated persisted policy learning state.",
        )

    policy_snapshot = build_policy_learning_snapshot(meta_after)

    return SuggestPatchResponse(
        proposal=proposal,
        policyVersionUsed=meta_after.policy_version,
        checkpointIdUsed=meta_after.checkpoint_id,
        activePolicyHeadId=body.context.activePolicyHead,
        controllerVersion=CONTROLLER_VERSION,
        inferenceOnly=body.inferenceOnly,
        trainingPerformed=False,
        policyMetadata=policy_snapshot,
    )


@app.post("/train", response_model=TrainUpdateResponse)
def train_update(body: TrainUpdateRequest) -> TrainUpdateResponse:
    if not body.experiences:
        raise HTTPException(status_code=422, detail="At least one experience is required.")

    head_ids = {experience.policyHeadId for experience in body.experiences}
    if len(head_ids) != 1:
        raise HTTPException(
            status_code=422,
            detail="All experiences in one train request must share the same policyHeadId.",
        )

    store = get_policy_store()
    result = store.train_on_experiences(body.experiences)
    meta = store.get_metadata()
    policy_head_id = body.experiences[0].policyHeadId

    status: str = "accepted"
    if not result.update_applied and result.skipped_reason is not None:
        status = "skipped"

    return TrainUpdateResponse(
        status=status,  # type: ignore[arg-type]
        message=(
            f"Processed {result.experience_count} experience(s); "
            f"policy v{result.policy_version_before} → v{result.policy_version_after}, "
            f"training steps {meta.training_steps}."
        ),
        policyHeadId=policy_head_id,
        weightsUpdated=result.weight_updates > 0,
        experienceCount=result.experience_count,
        policyVersion=meta.policy_version,
        trainingSteps=meta.training_steps,
        updateApplied=result.update_applied,
        policyVersionBefore=result.policy_version_before,
        policyVersionAfter=result.policy_version_after,
        checkpointIdBefore=result.checkpoint_id_before,
        checkpointIdAfter=result.checkpoint_id_after,
        rewardMean=result.reward_mean,
        lossValue=result.loss_value,
        skippedReason=result.skipped_reason,
    )
