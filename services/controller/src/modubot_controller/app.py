from fastapi import FastAPI, HTTPException

from modubot_controller.config import CONTROLLER_VERSION, DEFAULT_POLICY_HEAD_ID, STRATEGY_ID, TRAINING_MODE
from modubot_controller.models import (
    ControllerMetadata,
    HealthResponse,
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
            "suggest": "POST /suggest",
            "train": "POST /train",
        },
    )


@app.post("/suggest", response_model=SuggestPatchResponse)
def suggest_patch(body: SuggestPatchRequest) -> SuggestPatchResponse:
    store = get_policy_store()
    proposal = suggest_with_policy(body.context, store, request_id=body.requestId)
    return SuggestPatchResponse(proposal=proposal)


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
    updated = store.train_on_experiences(body.experiences)
    meta = store.get_metadata()
    policy_head_id = body.experiences[0].policyHeadId

    return TrainUpdateResponse(
        status="accepted",
        message=(
            f"Processed {len(body.experiences)} experience(s); "
            f"policy v{meta.policy_version}, training steps {meta.training_steps}."
        ),
        policyHeadId=policy_head_id,
        weightsUpdated=updated > 0,
        experienceCount=len(body.experiences),
        policyVersion=meta.policy_version,
        trainingSteps=meta.training_steps,
    )
