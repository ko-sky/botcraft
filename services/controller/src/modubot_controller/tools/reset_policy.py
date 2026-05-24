"""Reset local policy checkpoint state to baseline (dev/test)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from modubot_controller.config import POLICY_STATE_DIR
from modubot_controller.policy.store import PolicyStore


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Archive and reset ModuBot controller policy checkpoints to baseline. "
            "Preserves the append-only experience JSONL log."
        ),
    )
    parser.add_argument(
        "--state-dir",
        type=Path,
        default=POLICY_STATE_DIR,
        help=f"Policy state directory (default: {POLICY_STATE_DIR})",
    )
    parser.add_argument(
        "--no-archive",
        action="store_true",
        help="Delete active checkpoint files without archiving copies",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print reset summary as JSON",
    )
    return parser


def run_reset(*, state_dir: Path, archive: bool) -> dict[str, object]:
    store = PolicyStore(state_dir)
    before_version = store.get_metadata().policy_version
    metadata, archive_path = store.reset_to_baseline(archive=archive)

    return {
        "status": "reset",
        "message": (
            f"Policy reset to baseline (was v{before_version}, now v{metadata.policy_version})."
        ),
        "policyVersion": metadata.policy_version,
        "checkpointId": metadata.checkpoint_id,
        "updateCount": metadata.update_count,
        "trainingSteps": metadata.training_steps,
        "totalExperienceCount": metadata.total_experience_count,
        "checkpointArchived": archive_path is not None,
        "archivePath": archive_path,
        "experienceLogPreserved": True,
        "experienceLogEntryCount": store.experience_log.entry_count(),
        "stateDir": str(state_dir.resolve()),
    }


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    summary = run_reset(state_dir=args.state_dir, archive=not args.no_archive)

    if args.json:
        print(json.dumps(summary, indent=2))
    else:
        print(summary["message"])
        if summary["checkpointArchived"]:
            print(f"Archived checkpoint: {summary['archivePath']}")
        print(
            "Experience log preserved: "
            f"{summary['experienceLogEntryCount']} entries in {args.state_dir / 'experiences'}"
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
