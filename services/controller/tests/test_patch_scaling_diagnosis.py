"""
EPIC-09.1 Stream A — diagnose local_ai repeated patch scale on drive 10 m.

Observed failure (Docker / trained checkpoint):
  Run 1: 14000 ms → 37466 ms, scale ~2.676, actual 2.832 m
  Run 2: 37466 ms → 100284 ms, scale ~2.677, actual 7.578 m
  Expected after run 2: scale ~10/7.578 ≈ 1.319 (heuristic), not ~2.677 again.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from modubot_controller.models import LocalAiControllerContext, TrainUpdateExperience
from modubot_controller.policy.diagnosis import capture_suggest_context_snapshot
from modubot_controller.policy.features import heuristic_duration_scale
from modubot_controller.policy.store import PolicyStore, suggest_with_policy

FIXTURE_PATH = Path(__file__).resolve().parent.parent / "examples" / "sample_context.json"

# Observed run history from EPIC-09.1 report
RUN_0_DURATION_MS = 14_000
RUN_0_ACTUAL_M = 2.832
RUN_1_DURATION_MS = 37_466
RUN_1_ACTUAL_M = 7.578
RUN_2_DURATION_MS = 100_284
RUN_2_ACTUAL_M = 20.287
OBSERVED_SCALE_RUN_1 = 37_466 / 14_000  # ~2.676
HEURISTIC_SCALE_AFTER_RUN_1 = 10.0 / RUN_1_ACTUAL_M  # ~1.319


def _load_base_context_dict() -> dict:
    body = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    return copy.deepcopy(body["context"])


def _build_drive10m_context(
    *,
    actual_distance_meters: float,
    duration_ms: int,
    run_id: str,
    run_index: int,
    patch_sequence: int,
) -> LocalAiControllerContext:
    payload = _load_base_context_dict()
    error_meters = actual_distance_meters - 10.0

    for command in payload["currentCandidate"]["script"]["commands"]:
        command["durationMs"] = duration_ms

    payload["latestRun"]["runId"] = run_id
    payload["latestRun"]["runIndex"] = run_index
    metrics = payload["latestRun"]["metrics"]
    metrics["actualDistanceMeters"] = actual_distance_meters
    metrics["errorMeters"] = error_meters
    metrics["absoluteDistanceErrorMeters"] = abs(error_meters)
    metrics["durationMs"] = duration_ms
    metrics["distanceDeviation"] = (
        "on_target"
        if abs(error_meters) <= metrics["toleranceMeters"]
        else "overshoot"
        if error_meters > 0
        else "undershoot"
    )
    payload["latestRun"]["telemetrySummary"]["finalDistanceMeters"] = actual_distance_meters
    payload["latestRun"]["telemetrySummary"]["durationMs"] = duration_ms
    payload["patchSequence"] = patch_sequence

    return LocalAiControllerContext.model_validate(payload)


def _prime_checkpoint(store: PolicyStore, context: LocalAiControllerContext) -> None:
    """Simulate prior session train so suggest skips fresh heuristic-only fallback."""
    from modubot_controller.policy.features import extract_policy_features

    features = extract_policy_features(context)
    store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId="prior-session",
                runId="warmup",
                reward=1.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=OBSERVED_SCALE_RUN_1,
            )
        ]
    )
    assert store.metadata.checkpoint_loaded is True


@pytest.fixture
def diagnosis_store(tmp_path: Path) -> PolicyStore:
    return PolicyStore(tmp_path / "policy", deterministic=True)


class TestSuggestContextUsesLatestRun:
    def test_features_change_when_latest_run_changes(
        self,
        diagnosis_store: PolicyStore,
    ) -> None:
        context_run_0 = _build_drive10m_context(
            actual_distance_meters=RUN_0_ACTUAL_M,
            duration_ms=RUN_0_DURATION_MS,
            run_id="run-0",
            run_index=0,
            patch_sequence=0,
        )
        context_run_1 = _build_drive10m_context(
            actual_distance_meters=RUN_1_ACTUAL_M,
            duration_ms=RUN_1_DURATION_MS,
            run_id="run-1",
            run_index=1,
            patch_sequence=1,
        )

        snap_0 = capture_suggest_context_snapshot(context_run_0, diagnosis_store)
        snap_1 = capture_suggest_context_snapshot(context_run_1, diagnosis_store)

        assert snap_0.latest_run_actual_distance_meters == pytest.approx(RUN_0_ACTUAL_M)
        assert snap_1.latest_run_actual_distance_meters == pytest.approx(RUN_1_ACTUAL_M)
        assert snap_0.current_candidate_duration_ms == pytest.approx(RUN_0_DURATION_MS)
        assert snap_1.current_candidate_duration_ms == pytest.approx(RUN_1_DURATION_MS)
        assert snap_0.feature_actual_ratio != pytest.approx(snap_1.feature_actual_ratio)
        assert snap_1.heuristic_scale == pytest.approx(HEURISTIC_SCALE_AFTER_RUN_1, rel=1e-3)


class TestRepeatedScaleFailureMode:
    def test_repeated_policy_scale_reproduced_while_context_is_fresh(
        self,
        diagnosis_store: PolicyStore,
    ) -> None:
        """
        Captures EPIC-09.1 failure mode: policy scale stalls, context/heuristic do not.

        Passes as diagnosis — proves bug is bad policy output, not stale latestRun.
        """
        context_run_0 = _build_drive10m_context(
            actual_distance_meters=RUN_0_ACTUAL_M,
            duration_ms=RUN_0_DURATION_MS,
            run_id="run-0",
            run_index=0,
            patch_sequence=0,
        )
        _prime_checkpoint(diagnosis_store, context_run_0)

        proposal_1 = suggest_with_policy(context_run_0, diagnosis_store)
        scale_1 = proposal_1.changes[0].scaleFactor
        snap_1 = capture_suggest_context_snapshot(context_run_0, diagnosis_store)

        diagnosis_store.train_on_experiences(
            [
                TrainUpdateExperience(
                    sessionId=context_run_0.sessionId,
                    runId="run-0",
                    reward=-7.168,
                    policyHeadId="motor_duration_v1",
                    featureVector=extract_policy_features_from(context_run_0),
                    proposedScale=scale_1,
                    heuristicScaleHint=snap_1.heuristic_scale,
                )
            ]
        )

        context_run_1 = _build_drive10m_context(
            actual_distance_meters=RUN_1_ACTUAL_M,
            duration_ms=RUN_1_DURATION_MS,
            run_id="run-1",
            run_index=1,
            patch_sequence=1,
        )
        proposal_2 = suggest_with_policy(context_run_1, diagnosis_store)
        scale_2 = proposal_2.changes[0].scaleFactor
        snap_2 = capture_suggest_context_snapshot(context_run_1, diagnosis_store)

        assert snap_2.latest_run_actual_distance_meters == pytest.approx(RUN_1_ACTUAL_M)
        assert snap_2.feature_actual_ratio == pytest.approx(RUN_1_ACTUAL_M / 10.0, rel=1e-3)
        assert snap_1.feature_actual_ratio != pytest.approx(snap_2.feature_actual_ratio)
        assert snap_2.heuristic_scale == pytest.approx(HEURISTIC_SCALE_AFTER_RUN_1, rel=1e-3)

        scale_repeat_delta = abs(scale_1 - scale_2)
        heuristic_delta = abs(snap_1.heuristic_scale - snap_2.heuristic_scale)  # type: ignore[operator]

        assert scale_repeat_delta < 0.05
        assert heuristic_delta > 1.0
        assert scale_2 > snap_2.heuristic_scale * 1.5

    @pytest.mark.xfail(
        reason="EPIC-09.1 Stream B — policy should track heuristic after material latestRun change",
        strict=True,
    )
    def test_policy_scale_should_track_heuristic_after_run_1(
        self,
        diagnosis_store: PolicyStore,
    ) -> None:
        """Fix target — policy scale must follow updated latestRun, not repeat prior scale."""
        context_run_0 = _build_drive10m_context(
            actual_distance_meters=RUN_0_ACTUAL_M,
            duration_ms=RUN_0_DURATION_MS,
            run_id="run-0",
            run_index=0,
            patch_sequence=0,
        )
        _prime_checkpoint(diagnosis_store, context_run_0)

        scale_1 = suggest_with_policy(context_run_0, diagnosis_store).changes[0].scaleFactor
        diagnosis_store.train_on_experiences(
            [
                TrainUpdateExperience(
                    sessionId=context_run_0.sessionId,
                    runId="run-0",
                    reward=-7.168,
                    policyHeadId="motor_duration_v1",
                    featureVector=extract_policy_features_from(context_run_0),
                    proposedScale=scale_1,
                )
            ]
        )

        context_run_1 = _build_drive10m_context(
            actual_distance_meters=RUN_1_ACTUAL_M,
            duration_ms=RUN_1_DURATION_MS,
            run_id="run-1",
            run_index=1,
            patch_sequence=1,
        )
        scale_2 = suggest_with_policy(context_run_1, diagnosis_store).changes[0].scaleFactor
        snap_2 = capture_suggest_context_snapshot(context_run_1, diagnosis_store)

        assert scale_2 == pytest.approx(snap_2.heuristic_scale, rel=0.08)


def extract_policy_features_from(context: LocalAiControllerContext) -> list[float]:
    from modubot_controller.policy.features import extract_policy_features

    return extract_policy_features(context)


class TestDrive10mRunHistorySequence:
    def test_repeated_scale_drives_overshoot_risk_on_third_patch(
        self,
        diagnosis_store: PolicyStore,
    ) -> None:
        """Repeated ~constant scale overshoots vs target-correct ~1.32x after run 2."""
        context_run_0 = _build_drive10m_context(
            actual_distance_meters=RUN_0_ACTUAL_M,
            duration_ms=RUN_0_DURATION_MS,
            run_id="run-0",
            run_index=0,
            patch_sequence=0,
        )
        _prime_checkpoint(diagnosis_store, context_run_0)

        scale_1 = suggest_with_policy(context_run_0, diagnosis_store).changes[0].scaleFactor
        patched_duration_1 = round(RUN_0_DURATION_MS * scale_1)

        context_run_1 = _build_drive10m_context(
            actual_distance_meters=RUN_1_ACTUAL_M,
            duration_ms=patched_duration_1,
            run_id="run-1",
            run_index=1,
            patch_sequence=1,
        )
        scale_2 = suggest_with_policy(context_run_1, diagnosis_store).changes[0].scaleFactor
        patched_duration_2 = round(patched_duration_1 * scale_2)
        heuristic_third = 10.0 / RUN_1_ACTUAL_M
        expected_third_duration = round(patched_duration_1 * heuristic_third)

        assert abs(scale_1 - scale_2) < 0.05
        assert scale_2 > heuristic_third * 1.5
        assert patched_duration_2 > expected_third_duration * 1.5
