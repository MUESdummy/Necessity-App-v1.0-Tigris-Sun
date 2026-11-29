#!/usr/bin/env bash
set -eu -o pipefail

# Build a data-only Git tree. Read the previous receipts without checking out or
# running anything from the data branch. Push only a normal fast-forward update.
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ref=refs/heads/weather-data
prior=$(git ls-remote --heads origin "$ref")
parent=()
if [[ -n "$prior" ]]; then
    git fetch --quiet --depth=1 origin "$ref"
    parent=(-p "$(git rev-parse FETCH_HEAD)")
    git show FETCH_HEAD:forecasts.json > "$work/previous.json"
fi

node scripts/refresh-weather-feed.mjs "$work/previous.json" "$work/forecasts.json"
blob=$(git hash-object -w "$work/forecasts.json")
tree=$(printf '100644 blob %s\tforecasts.json\n' "$blob" | git mktree)
if [[ -n "$prior" && "$tree" == "$(git rev-parse 'FETCH_HEAD^{tree}')" ]]; then
    exit 0
fi
commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree "$tree" "${parent[@]}" -m 'Refresh verified nine-day weather records')
git push origin "$commit:$ref"
