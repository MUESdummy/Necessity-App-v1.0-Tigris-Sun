#!/usr/bin/env bash
# Run only from a trusted main checkout. No scripts or hooks from the evidence branch.
set -euo pipefail
phase=$1
work=$2
ref=refs/heads/forecast-evidence
export GIT_INDEX_FILE="$work/forward-index"
previous="$work/previous"
dest="$work/new"
today=$(date -u +%F)
# Only download prior ledger entries and the latest raw pair, never historical
# multi-megabyte panels. Keep the public feed's index and configuration separate.
evidence_git() {
    git -c remote.origin.promisor=true -c remote.origin.partialclonefilter=blob:none "$@"
}
if [[ "$phase" == prepare ]]; then
    mkdir -p "$previous"
    prior=$(git ls-remote --heads origin "$ref")
    if [[ -n "$prior" ]]; then
        evidence_git fetch --quiet --no-tags --depth=1 --filter=blob:none origin "$ref"
        git rev-parse FETCH_HEAD > "$work/forward-parent"
        evidence_git read-tree 'FETCH_HEAD^{tree}'
        # Load only regular files with canonical ledger names. Never extract a
        # previous working tree, symbolic links, filters or remote configuration.
        evidence_git ls-files -s > "$work/entries"
        awk '$1!="100644" || NF!=4 {exit 1}' "$work/entries"
        awk '{print $4}' "$work/entries" > "$work/names"
        grep -Ex 'ledger/[0-9]{13}-[0-9a-f]{12}\.json\.gz' "$work/names" > "$work/restore"
        echo latest.json >> "$work/restore"
        for name in daily events; do
            file=$(grep -Ex "research/continuity/raw/$name/[0-9]{4}-[0-9]{2}-[0-9]{2}\.json\.gz" "$work/names" | tail -1 || true)
            if [[ -n "$file" ]]; then
                echo "$file" >> "$work/restore"
            fi
        done
        evidence_git checkout-index --prefix="$previous/" --stdin < "$work/restore"
        while read -r file; do
            if [[ "$file" == research/continuity/raw/* ]]; then
                if [[ -e "$file" ]]; then
                    cmp "$previous/$file" "$file"
                else
                    cp -- "$previous/$file" "$file"
                fi
            fi
        done < "$work/restore"
    else
        git read-tree --empty
    fi
    touch "$work/ready"
    options=()
    if [[ "$today" == *-01 ]]; then
        options+=(--full)
    fi
    # The first complete pair is reused for later runs on the same UTC day.
    timeout 300 python3 -B research/continuity/events.py refresh "${options[@]}" &
    events_pid=$!
    timeout 300 python3 -B research/continuity/observed.py refresh &
    daily_pid=$!
    failed=0
    wait "$events_pid" || failed=1
    wait "$daily_pid" || failed=1
    if ((failed==0)) && python3 -B research/forward/signals.py "$work/signals.json" --daily; then
        exit 0
    fi
    touch "$work/outage"
    exit 1
fi
[[ "$phase" == publish && -f "$work/ready" ]]
node research/forward/run.mjs capture "$work" "$previous" "$dest" "$(git rev-parse HEAD)"
# Recompute from the archived bytes, including the original daily/event inputs.
# Only the newest batch needs to be copied to the replay directory.
cp -R "$dest/." "$previous/"
node research/forward/run.mjs verify "$previous"
parent=()
if [[ -f "$work/forward-parent" ]]; then
    parent=(-p "$(cat "$work/forward-parent")")
fi
find "$dest" -type f -printf '%P\n' > "$work/new-files"
while read -r file; do
    blob=$(git hash-object -w "$dest/$file")
    if [[ "$file" != latest.json ]] && git ls-files --error-unmatch "$file" >/dev/null 2>&1; then
        [[ "$blob" == "$(git rev-parse ":$file")" ]] || { echo "Refusing to overwrite $file"; exit 1; }
    else
        git update-index --add --cacheinfo "100644,$blob,$file"
    fi
done < "$work/new-files"
tree=$(evidence_git write-tree)
commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree "$tree" "${parent[@]}" -m 'Preserve public forecasts, paired replays and confirmed outcomes')
evidence_git push origin "$commit:$ref"
