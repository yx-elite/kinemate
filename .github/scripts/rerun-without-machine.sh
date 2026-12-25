#!/usr/bin/env bash
# Re-runs the jobs of a workflow run that GitHub cancelled because it had no free computer for them.
# Called by .github/workflows/rerun.yml. Try it by hand, without re-running anything:
#   DRY_RUN=1 .github/scripts/rerun-without-machine.sh <owner/repo> <run id> [attempt]
set -euo pipefail

repo=$1
run=$2
max_reruns=20
no_computer="was not acquired by Runner"

read -r current head_repo branch sha < <(
  gh api "repos/$repo/actions/runs/$run" --jq '[.run_attempt, .head_repository.full_name, .head_branch, .head_sha] | @tsv'
)
attempt=${3:-$current}

# The first attempt is not a re-run.
if ((attempt > max_reruns)); then
  echo "Stopped: $max_reruns re-runs are used up. Re-run the cancelled jobs by hand."
  exit 0
fi

# Any other reason, such as a failed test or a run stopped by hand, needs a person.
jobs=$(
  gh api --paginate "repos/$repo/actions/runs/$run/attempts/$attempt/jobs?per_page=100" \
    --jq '.jobs[] | select(.conclusion != "success" and .conclusion != "skipped") | [.id, .name] | @tsv'
)
if [[ -z $jobs ]]; then
  echo "Nothing to re-run."
  exit 0
fi
while IFS=$'\t' read -r id name; do
  reasons=$(gh api "repos/$repo/check-runs/$id/annotations" --jq '.[].message')
  if [[ $reasons != *"$no_computer"* ]]; then
    echo "Left alone: \"$name\" got a computer or was stopped for another reason."
    exit 0
  fi
  echo "No computer for \"$name\"."
done <<<"$jobs"

# Re-running an old commit would cancel the run of the newer one on the same branch. The run of a
# release has its tag in the branch's place.
newest=$(gh api "repos/$head_repo/git/ref/heads/$branch" --jq .object.sha 2>/dev/null) ||
  newest=$(gh api "repos/$head_repo/commits/refs/tags/$branch" --jq .sha 2>/dev/null) || true
if [[ $newest != "$sha" ]]; then
  echo "Left alone: $branch has a newer commit, or is gone."
  exit 0
fi

echo "Re-run $attempt of $max_reruns."
[[ -n ${DRY_RUN:-} ]] || gh run rerun "$run" --repo "$repo" --failed
