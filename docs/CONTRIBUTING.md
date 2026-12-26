# Letting another computer (or another AI) work on this site

Who this is for: you, on the machine that already has the project. It is written as things to type and
buttons to press, in order. Nothing here needs you to understand git internals.

**Where things stand right now:** steps 1-3 are done. The repository is
`https://github.com/ampworkshopbusiness-dev/amp-workshop`, `main` is pushed and protected, and the wording
edits made on a phone have been baked into `src/data`. **Step 4 - the token you hand out - is the only
setup left.** The repository is public, not private: on a free GitHub account, branch protection and
rulesets are both refused on a private repository ("Upgrade to GitHub Pro or make this repository public"),
and a `main` nobody can push to was worth more than an unreadable source tree. Everything in it is already
on the live site.

The commands below stay written as a runbook, so the setup can be repeated if this repository is ever
deleted or moved. A helper that clones the repository reads [`../AGENTS.md`](../AGENTS.md) in the project
root; this file is the one-time setup only you can do, by hand.

---

## Part 1 - one-time setup, on this Mac

### 1. Log in to GitHub from the terminal

```
gh auth login
```

Answer: `GitHub.com` → `HTTPS` → `Yes` (authenticate Git with your GitHub credentials) → `Login with a web
browser` → copy the 8-character code into github.com/login/device. This is your account, so this part is
yours to do; an AI should never run it for you, and your password should never appear in a chat window.
Done 2026-12-06 as `ampworkshopbusiness-dev`.

**Check it worked:** `gh auth status` says you are logged in.

### 2. Turn the folder into a repository

From the project folder:

```
gh repo create amp-workshop --public --source=. --remote=origin --push
```

That creates the repository under your account, names it `amp-workshop`, connects this folder to it as
`origin`, and uploads what is committed.

**Why `--public` rather than `--private`:** `--private` was the original plan, and it worked for creating
the repository - but GitHub refused both branch protection and rulesets on it afterwards, on the free
account, with *"Upgrade to GitHub Pro or make this repository public to enable this feature."* A repository
you cannot lock is worse than one the world can read, and nothing in the tree is secret: `.dev.vars`,
`dist/`, `handoff/` and `shots/` are gitignored, and the two committed env files hold only values that are
compiled into the browser bundle anyway. If you later pay for GitHub Pro you can flip it back with
`gh repo edit ampworkshopbusiness-dev/amp-workshop --visibility private` - then re-run step 3, because a
visibility change is not something I have tested and it may reset the rules.

**Before you run it, look at what is about to go up:**

```
git status --short
```

Anything listed there is work that is not committed yet. `.dev.vars` (the real token), `dist/`,
`node_modules/`, `handoff/` and `shots/` are ignored and will not be uploaded. If you see a file you did
expect to be ignored, stop and check it before pushing - a secret pushed to GitHub stays in the history
even after you delete it.

**Check it worked:** `git remote -v` prints a `github.com` URL twice, and the repository appears on
github.com with your files.

### 3. Make `main` the only approved version

Applied 2026-12-06 through the API rather than the Settings screen. The rules on `main` are: a change must
arrive as a pull request, **zero approvals** are needed to merge one, admins cannot bypass the rule, force
pushes are blocked, and the branch cannot be deleted.

Zero approvals is deliberate. Contributors push with *your* token, so GitHub sees the pull request as
authored by you - and GitHub does not let anyone approve their own pull request. Requiring one approval
would have meant nothing could ever be merged. Your review is still the gate: you cannot approve, but you
are the only one who can press **Merge**, and nothing deploys until you run `npm run deploy`.

**Check it is still on:**

```
gh api repos/ampworkshopbusiness-dev/amp-workshop/branches/main/protection \
  --jq '"require PR=\(.required_pull_request_reviews != null) approvals=\(.required_pull_request_reviews.required_approving_review_count) admin_bypass=\(.enforce_admins.enabled | if . then "blocked" else "ALLOWED" end)"'
```

**Re-apply it after a visibility change or an accidental delete** - this is the exact body that worked;
the GitHub web UI offers the same under **Settings → Branches → Add branch protection rule** with
*Require a pull request before merging* and *Do not allow bypassing the above settings* ticked:

```
gh api --method PUT repos/ampworkshopbusiness-dev/amp-workshop/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": null,
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON
```

Two notes from applying it: `"restrictions": null` is required for a personal repository (omitting it
returns *"restrictions wasn't supplied"*, and supplying a list returns *"Only organization repositories can
have users and team restrictions"*), and every rule needs the repository to be public on a free account.

Now nobody - including a helper with write access, and including you in a hurry - can change the live
source with a plain `git push`. That was proven the blunt way: an empty commit pushed straight at `main`
came back `remote rejected - Changes must be made through a pull request`.

### 4. Make the token you hand out

GitHub → your avatar → **Settings** → **Developer settings** → **Fine-grained personal access tokens** →
**Generate new token**:

- Token name: `helper`
- **Repository access → Only select repositories → `amp-workshop`** (this is the important line - it
  cannot reach anything else you own)
- Permissions → Contents: **Read and write**
- Everything else: no access

That token is what a second computer or an AI needs. It can push branches. It cannot change settings,
delete the repository, or see your other work.

**To take it back:** same screen → the token → **Revoke**. Reissuing takes about a minute, and nothing
breaks until the old one stops working.

---

## Part 2 - on the other machine, or with an AI helper

Send this to the other computer (or paste it into an AI as its instructions). A coding agent pointed at
the repository root picks up `AGENTS.md` on its own, so this list is for a plain terminal or an assistant
that cannot read files. It is the same list the `/dev` Handoff tab writes into
`handoff/ampworkshop-contributor-brief.md`, which also carries the business facts, the routes and the
known gaps.

```
git clone https://github.com/ampworkshopbusiness-dev/amp-workshop.git
cd amp-workshop
npm ci
git switch -c <short-name-for-the-change>
```

Cloning needs nothing - the repository is public, so a stranger could read it. The step that asks for the
token from step 4 is `git push`. On Windows do this in **Git Bash**, not PowerShell: `scripts/domains.sh`
is a shell script, and Node has to be `22.12` or newer for `wrangler` to run.

Then: make the change (copy lives in `src/data`, layout in `src/components` and `src/pages`), and prove
it:

```
npm run typecheck && npm run content:check && npm run builds:check && npm run build
npm run preview        # then open http://localhost:4173 at a phone width and use the thing
```

All four checks must pass, and the page must actually work at phone width - a typecheck proves the code
compiles, not that the site behaves. `builds:check` is the build lab's gate: it walks every motor ×
controller × tire × frame pairing plus the slider extremes and fails on a non-finite figure or on a warning
that did not fire when its condition was true. If you add a warning kind to `planBuild`, add it there too -
the gate is written to notice.

```
git add -A
git commit
git push -u origin <branch>
```

Then open a **pull request** on GitHub: the site shows a yellow bar after a push, with a **Compare &
pull request** button.

Two rules for any helper: never commit straight onto `main`, and never publish something that has not been
merged. Deploying is the helper's job now (you handed it over on 2026-12-07): it runs `npm run deploy` from
merged `main`, then proves the live host actually changed.

---

## Part 3 - reviewing, after the change is live

The helper now merges its own pull request and publishes it - but only once the four gates pass and it has
seen the change working at 390px in a browser. So you review the merged commit rather than approving the
merge first:

1. Open the GitHub app (or github.com in a browser) → the repository → **Pull requests** → the one that
   just merged. Read the description, then the **Files changed** tab. That tab shows every line added and
   removed, in colour, so you can see exactly what moved.
2. If something is wrong, say so - leave a comment on that line, or just say it in chat. The fix goes in
   the same way: branch, gates, merge, publish. Nothing gets force-pushed or rewritten after the fact.
3. By then the live site should already be the merged version. If it is not, tell the helper rather than
   running `npm run deploy` yourself: two uploads in flight at once can leave the site serving HTML where
   a script belongs, and the page still looks fine until you check.

You are approving a diff, not trusting a description. If the diff is bigger than the change you asked
for, that is the signal to say no.

---

## Part 4 - the one thing that bites

The editing panel at `/dev` does not change these files. It stores wording changes in Cloudflare's KV
store, and the browser puts them on top of whatever the code says. So a helper's text change can be
merged, deployed, and still invisible - the stored edit wins.

`npm run bake` fixes that: it reads the stored list, writes each change into the `src/data` file that
already holds it, prints what it touched, refuses anything it cannot place, and then runs the three
checks. The values it replaced are saved in `docs/bake-report.json`.

Run it whenever the stored list has grown, and after you have looked at the live site and agree it looks
the same as the code, empty the list in `/dev` so the repository is the only place words can change.

---

## If a machine cannot reach GitHub

`npm run handoff` writes `handoff/` - the contributor brief plus a copy of the source. Carry that folder
over by any means, and commit and push from a machine that can reach GitHub. It is slower, and it is the
reason the zip still exists.
