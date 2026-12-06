# Letting other computers and other AIs contribute

**Status: for your review. Nothing here has been built yet.**
Written 2026-12-05. Decisions in this doc were made by you in chat the same day.

## What is actually wrong today

Three things stop a second computer - or a second AI - from doing useful work here.

1. **The words live in two places.** The code files on this Mac hold one version of
   the text. Cloudflare holds 13 more changes you made by tapping the live site on
   your phone. The phone changes win. So an AI that clones the code, improves a
   paragraph and gets it accepted changes *nothing* on the site you can see.
2. **There is no history.** The folder has never had a commit. There is no
   before/after to review, no way to undo a bad change, and no way for two machines
   to share code except by zipping the whole thing and hoping.
3. **The door lock is a joke.** The editing panel accepts a built-in passcode of
   `3333` if you never set a real one. Anyone who finds it can rewrite your prices,
   your radius, or your phone-number-free contact details on the live site.

## What you decided

- Contributors change **code and layout**, not just wording. That means real source
  access, so we need a repository with reviewable diffs.
- The repository lives on **GitHub, private**. *Revised 2026-12-06 to **public** on the owner's call:
  GitHub Free refuses both branch protection and rulesets on a private repository, and the lock on `main`
  was worth more than an unreadable tree. Step 4 stands otherwise.*
- **One shared token** that you hand out, rather than an account per helper.
- We **bake the phone changes into the code**, then make the code the only truth.
- Sequence: **A** - lock the door, bake, start history, push to GitHub, rewrite the
  contributor instructions.

## The five steps

Each step lists who does it, how we know it worked, and how it comes back out.

### 1. Lock the door

- **You:** type a real passcode into Cloudflare's settings for this project
  (the `DEV_PASSCODE` secret). Do not send it to me in chat, and do not paste it
  anywhere I can see - that is the one rule here.
- **Me:** delete the built-in `3333` fallback in `functions/api/session.ts` and make
  the sign-in screen refuse everyone when no secret is set, instead of quietly
  accepting a default.
- **Check:** one deliberate wrong guess returns "no". One deliberate `3333` attempt
  returns 401. Your real code returns a session.
- **Undo:** put the fallback back. (We will not want to.)

### 2. Bake the 13 phone changes into the code

You have made 14 changes on your phone. One of them is already the same as the code,
so 13 are real. Twelve of those get baked in; the one that is a mistake gets thrown
away (see the table).

A new command, `npm run bake`, reads the live change list, writes each one into the
same `src/data` module the editing panel already uses - so a key like
`copy.home.h1` lands in the same place the panel would have put it - and prints
exactly what it touched. It refuses any key it cannot find in the code rather than
inventing a new one. It runs the normal checks (`typecheck`, `content:check`,
`build`) afterwards and refuses to finish if any fail.

Then, and only after you have seen the site look identical: the live change list is
cleared in Cloudflare, so there is one master again.

- **Check:** the live site looks the same before and after, byte for byte in the
  places that matter. Then the code files are the only place text can change.
- **Undo:** the old values are kept in a file next to the bake output, and step 2
  happens before step 3, so it is still a plain folder copy to roll back.

### 3. Start the history

First real commit of the whole project, then commits from there on. This is the step
that makes "show me what you changed" possible.

- **Check:** `git log` has a baseline commit; `git diff` shows a contributor's work.
- **Undo:** nothing to undo - a history you delete is only a history.

### 4. GitHub, private

- **You:** log in to GitHub once on this Mac (`gh auth login` in Terminal). I cannot
  and should not do this part, because it is your account.
- **Me:** create the private repo, push, and set `main` so it can only change by an
  accepted pull request.
- **The token you hand out:** a fine-grained token, scoped to *this one repository*,
  allowed to write code but not to change settings, delete the repo, or reach any
  other repo you own. Revoke-and-reissue takes 30 seconds and is written into the
  instructions so you know how.
- **Honest limit:** one token means one identity. Every change is authored as *you*.
  The protection rules stop accidents, which is the realistic failure mode with an
  AI helper. They do not stop someone determined who holds your token.

### 5. Rewrite the contributor instructions

`npm run handoff` today produces a zip and a brief that say "edit these files and
send them back". It becomes: clone this URL, work on a branch, run these three
commands, open a pull request, and here is what is already known and unsolved. The
zip stays as a fallback for a machine with no GitHub.

## The 14 live changes, and what I'd do with each

Generated by `scripts/bake-probe.mjs` against the live site on 2026-12-05. "Bake"
means it becomes the new value in the code files.

| # | What | In the code files | On your live site | Do |
|---|---|---|---|---|
| 1 | Service radius | 30 | 30 | **Drop** - already the same, nothing to bake |
| 2 | Battery category name | Battery & range | Battery & **R**ange | Bake |
| 3 | Motor category name | Motor & drive | Motor & **D**rive | Bake |
| 4 | Electrical category name | Electrical & power | Electrical & **P**ower | Bake |
| 5 | Controllers category name | Controllers & tuning | Controllers & **T**uning | Bake |
| 6 | Display category name | Display & sensors | Display & **S**ensors | Bake |
| 7 | Motor tagline | "no power from a stop" | "**little/**no power from a stop" | Bake |
| 8 | Electrical tagline | "Cuts out at random" | "Cuts out **randomly**" | Bake |
| 9 | Home badge | One person, no shop front | A single person shop | Bake |
| 10 | Home headline | "Mobile e-bike repair, and diagnosis you can run yourself." | "Mobile e-bike shop, with diagnosis you can do yourself." | Bake |
| 11 | Home intro, first half | "I ride to where the bike already lives - driveway, apartment lot, garage - within" | "I go where the bike already lives: driveway, apartment, or garage - within" | Bake |
| 12 | Home intro, second half | "The troubleshooter on this site is the same checklist, for riders who'd rather run it first." | "This website's troubleshooter has the same checklist, for riders who'd rather have an answer first." | Bake |
| 13 | Service-area line | "Mobile e-bike repair within 30 miles of Los Gatos, covering Cupertino, Redwood City, Santa Cruz and the towns in between" | "I come to you - mobile e-bike repair within 30 miles of Los Gatos!" | **Bake, but see below** |
| 14 | Brakes category name | **Brakes** | **Pedal Assist (PAS) & Drivetrain** | **Throw away** |

Two of these need a decision from you, and they are the reason this section exists:

- **#14 is a mistake, not an edit.** The live site renamed the *Brakes* card to
  "Pedal Assist (PAS) & Drivetrain", which is already the name of a different card.
  That is why your screenshot had two cards with the same title. I'd throw this one
  away and keep "Brakes".
- **#13 leaves a punctuation bruise.** The inquiry form glues that line straight onto
  the next sentence, so the exclamation mark now reads
  *"...within 30 miles of Los Gatos!. To get a real quote, send the bike model..."*
  The version in the code files ends without punctuation and reads correctly. I'd
  bake the words but lose the `!`, or keep your longer version. Your call.

## What this deliberately does not include

- **No per-helper accounts.** You chose one token.
- **No new review website.** GitHub's own pull-request screen on your phone is the
  review tool.
- **No automatic deploys yet.** Cloudflare can build straight from GitHub later, so a
  broken contribution shows up as a failed build instead of a broken live site. That
  is worth doing, but it is a separate step with its own secrets, after this works.
- **No CI beyond the three checks you already run.**

## What I need from you

1. Yes/no on the two flagged patches above (#14 throw away, #13 lose the `!`).
2. The `DEV_PASSCODE` set in Cloudflare by you - step 1 cannot finish without it.
3. `gh auth login` in Terminal when we reach step 4.
4. Permission to make the first commit (step 3), since that starts your history.
