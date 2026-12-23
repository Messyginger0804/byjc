#!/bin/sh
# Vercel's "ignore build" step (`ignoreCommand` in vercel.json): exit 0 skips the deployment, exit 1 builds it.
# Skips a production deployment when nothing that reaches the site changed since the last one, because every
# deployment empties the page cache. Anything unclear is built. See docs/context/edge-and-deploy.md.

build() {
  echo "Building: $1"
  exit 1
}

[ "$VERCEL_ENV" = production ] || build "not a production deployment"
[ -z "$FORCE_BUILD" ] || build "FORCE_BUILD is set"

previous=$VERCEL_GIT_PREVIOUS_SHA
[ -n "$previous" ] || build "no previous deployment given"
git cat-file -e "$previous^{commit}" 2>/dev/null || build "the previous commit is not in this clone"
head=$(git rev-parse HEAD) || build "git failed"
[ "$previous" != "$head" ] || build "the same commit again"

# --no-renames: a source file moved into docs/ has to show up as deleted.
# Names with unusual characters come out in double quotes, match no pattern below and are built.
files=$(git diff --name-only --no-renames "$previous" "$head") || build "git failed"
[ -n "$files" ] || build "no file changed"

while IFS= read -r file; do
  case $file in
    src/*.test.js | src/*.test.jsx) ;;
    src/* | public/*) build "$file changed" ;;
    docs/* | e2e/* | .github/* | .husky/* | scripts/perf/* | scripts/budgets/* | scripts/*.test.js | tools/lighthouse/* | *.md) ;;
    *) build "$file changed" ;;
  esac
done <<LIST
$files
LIST

echo "Skipping: only documentation, tests or workflows changed since $previous"
exit 0
