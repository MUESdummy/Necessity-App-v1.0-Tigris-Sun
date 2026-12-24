#!/usr/bin/env bash
set -eu -o pipefail

# Generate from the checked-out source. The data branch is read as blobs and is
# never executed. Update only the public files whose validators succeeded.
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ref=refs/heads/weather-data
prior=$(git ls-remote --heads origin "$ref")
parent=()
export GIT_INDEX_FILE="$work/index"
if [[ -n "$prior" ]]; then
    git fetch --quiet --depth=1 origin "$ref"
    parent=(-p "$(git rev-parse FETCH_HEAD)")
    prior_tree=$(git rev-parse 'FETCH_HEAD^{tree}')
    git read-tree 'FETCH_HEAD^{tree}'
    for file in forecasts.json market-status.json market-nasdaq.json; do
        if git cat-file -e "FETCH_HEAD:$file" 2>/dev/null; then
            git show "FETCH_HEAD:$file" > "$work/previous-$file"
        fi
    done
fi
failed=0
verified=()
if node scripts/refresh-weather-feed.mjs "$work/previous-forecasts.json" "$work/forecasts.json"; then
    verified+=(forecasts.json)
else
    echo '::warning::Weather retrieval failed; the existing publication remains in place.'
    failed=1
fi
if node scripts/refresh-nasdaq-quotes.mjs "$work/previous-market-nasdaq.json" "$work/market-nasdaq.json"; then
    verified+=(market-nasdaq.json)
    export NECESSITY_PUBLIC_NASDAQ_RECEIPT="$work/market-nasdaq.json"
else
    echo '::warning::Nasdaq source receipt preparation failed; keeping its prior publication.'
    failed=1
fi
# The downloadable website source can also run without the research directory.
if [[ -f research/forward/publish.sh ]]; then
    if ! bash research/forward/publish.sh prepare "$work"; then
        echo '::warning::Archive preparation failed. Continue the normal public refresh.'
        failed=1
    fi
    if [[ -f "$work/ready" ]]; then
        export NECESSITY_PUBLIC_PANELS="$work/panels"
    fi
fi
if (node scripts/build-option-accuracy.mjs "$work/market-replay.json" &&
      node scripts/refresh-market-status.mjs "$work/market-replay.json" "$work/previous-market-status.json" "$work/market-status.json"); then
    verified+=(market-status.json)
else
    echo '::warning::Market validation failed; the existing publication remains in place.'
    failed=1
fi
if ((${#verified[@]}==0)); then
    exit 1
fi
for file in "${verified[@]}"; do
    blob=$(git hash-object -w "$work/$file")
    git update-index --add --cacheinfo "100644,$blob,$file"
done
tree=$(git write-tree)
if [[ -z "$prior" || "$tree" != "$prior_tree" ]]; then
    commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree "$tree" "${parent[@]}" -m 'Refresh verified public weather and financial observations')
    git push origin "$commit:$ref"
fi
if [[ -f "$work/ready" && -s "$work/market-status.json" ]]; then
    if ! bash research/forward/publish.sh publish "$work"; then
        echo '::error::Public forecast trial failed. Inspect the run before using the evidence.'
        failed=1
    fi
fi
exit "$failed"
