from fastapi import FastAPI, HTTPException

from modubot_controller.config import CONTROLLER_VERSION, DEFAULT_POLICY_HEAD_ID, EXPERIENCE_LOG_ENABLED, STRATEGY_ID, TRAINING_MODE
from modubot_controller.models import (
    ControllerMetadata,
    HealthResponse,
    LastTrainUpdateSummary,
    LearningStatusResponse,
    PolicyHeadMetadata,
    SuggestPatchRequest,
    SuggestPatchResponse,
    TrainUpdateRequest,
    TrainUpdateResponse,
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


@app.get("/learning/status", response_model=LearningStatusResponse)
def learning_status() -> LearningStatusResponse:
    store = get_policy_store()
    meta = store.get_metadata()
    last_raw = store.experience_log.read_last_entry()

    return LearningStatusResponse(
        policyVersion=meta.policy_version,
        updateCount=meta.update_count,
        totalExperienceCount=meta.total_experience_count,
        lastRewardMean=meta.last_reward_mean,
        lastLossValue=meta.last_loss_value,
        lastUpdatedAt=meta.last_updated_at,
        checkpointId=meta.checkpoint_id,
        activePolicyHeadId=meta.active_policy_head_id,  # type: ignore[arg-type]
        experienceLogEnabled=EXPERIENCE_LOG_ENABLED,
        experienceLogPath=str(store.experience_log.log_path),
        experienceLogEntryCount=store.experience_log.entry_count(),
        lastTrainUpdate=_parse_last_train_update(last_raw),
    )


@app.post("/suggest", response_model=SuggestPatchResponse)
def suggest_patch(body: SuggestPatchRequest) -> SuggestPatchResponse:
    store = get_policy_store()
    meta = store.get_metadata()
    proposal = suggest_with_policy(body.context, store, request_id=body.requestId)

    return SuggestPatchResponse(
        proposal=proposal,
        policyVersionUsed=meta.policy_version,
        checkpointIdUsed=meta.checkpoint_id,
        activePolicyHeadId=body.context.activePolicyHead,
        controllerVersion=CONTROLLER_VERSION,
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
