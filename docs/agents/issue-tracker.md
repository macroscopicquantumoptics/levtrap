# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues on `macroscopicquantumoptics/levtrap`. Use the `gh` CLI for all operations.

Each operation below lists the `gh issue` command and its `gh api` (REST) equivalent. Use the REST form wherever `gh issue` / `gh pr` porcelain or GraphQL is unavailable (for example in Claude Code cloud sessions). Below, `R` means `repos/macroscopicquantumoptics/levtrap`.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
  REST: `gh api R/issues -f title="..." -f body="..." -f 'labels[]=...'`
- **Read an issue**: `gh issue view <number> --comments`, filtering comments by `jq` and also fetching labels.
  REST: `gh api R/issues/<n>` and `gh api "R/issues/<n>/comments?per_page=100"`
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
  REST: `gh api -X GET R/issues -f state=open -f labels=... -f per_page=100 -f page=N` (drop entries that have a `pull_request` key; page manually, as `--paginate` can stop after one page).
- **Comment on an issue**: `gh issue comment <number> --body "..."`
  REST: `gh api R/issues/<n>/comments -f body="..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
  REST: `gh api R/issues/<n>/labels -f 'labels[]=...'` / `gh api -X DELETE R/issues/<n>/labels/<name>`
- **Close**: `gh issue close <number> --comment "..."`
  REST: comment as above, then `gh api -X PATCH R/issues/<n> -f state=closed`

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff. REST: `gh api R/pulls/<n>`, `gh api R/issues/<n>/comments`, and `gh api R/pulls/<n> -H "Accept: application/vnd.github.diff"`.
- **List external PRs for triage**: `gh pr list --state open --json number,title,body,labels,author,authorAssociation,comments` then keep only `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`). REST: `gh api -X GET R/pulls -f state=open -f per_page=100` (field `author_association`).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`. REST: the issue endpoints above work for PRs; close with `gh api -X PATCH R/pulls/<n> -f state=closed`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh api R/issues/42` (a PR has a `pull_request` key).

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --comments` (REST: `gh api R/issues/<n>` plus its comments).

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map` (REST: `gh api R/issues -f title=... -f body=... -f 'labels[]=wayfinder:map'`).
- **Child ticket**: an issue linked to the map as a GitHub sub-issue: `gh api R/issues/<map>/sub_issues -F sub_issue_id=<child-db-id>`. Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST R/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api R/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh api "R/issues/<map>/sub_issues?per_page=100"`, or the task list), keep `state == "open"`, drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me` (REST: `gh api R/issues/<n>/assignees -f 'assignees[]=<login>'`, login from `gh api user --jq .login`), the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far. REST forms as in Conventions; edit the map body with `gh api -X PATCH R/issues/<map> -f body=...`.
