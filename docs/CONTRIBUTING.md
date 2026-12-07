# Letting another computer (or another AI) work on this site

Who this is for: you, on the machine that already has the project. It is written as things to type and
buttons to press, in order. Nothing here needs you to understand git internals.

**Where things stand right now:** this folder has a git history on `main`, and the wording edits made on a
phone have been baked into `src/data` - but there is no GitHub repository yet, so steps 1-4 below have
never been run. A helper that clones the repository reads [`../AGENTS.md`](../AGENTS.md) in the project
root; this file is the one-time setup only you can do, by hand.

---

## Part 1 - one-time setup, on this Mac

### 1. Log in to GitHub from the terminal

```
gh auth login
```

Answer: `GitHub.com` → `HTTPS` → `Login with a web browser` → copy the 8-character code into
github.com/login/device. This is your account, so this part is yours to do; an AI should never run it
for you, and your password should never appear in a chat window.

**Check it worked:** `gh auth status` says you are logged in.

### 2. Turn the folder into a private repository

From the project folder:

```
gh repo create amp-workshop --private --source=. --remote=origin --push
```

That creates the repository under your account, names it `amp-workshop`, connects this folder to it as
`origin`, and uploads what is committed.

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

Repository → **Settings** → **Branches** → **Add branch protection rule**:

- Branch name pattern: `main`
- Tick **Require a pull request before merging**
- Tick **Do not allow bypassing the above settings**

Now nobody - including a helper with write access, and including you in a hurry - can change the live
source without you approving it. This is the control that makes handing out access safe against
accidents, which is the realistic failure mode with an AI helper.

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
git clone https://github.com/<you>/amp-workshop.git
cd amp-workshop
npm ci
git switch -c <short-name-for-the-change>
```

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
