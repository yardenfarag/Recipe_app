# ADR 056: An agent proposes fixes for bugs in our import code

**Status:** Proposed (PIN-251, part 3)
**Date:** 2026-12-28
**Deciders:** Yarden (to accept)

## Context

The recovery agent (ADR 055) marks a failed import "Looks like a bug" when it broke in our own code twice. Somebody then had to find the logs, find the cause and write the fix. Yarden asked for an agent that does this.

We have no staging: merging deploys the server for everyone. The repository is public, so pull requests, branches and job logs are too.

## Decision

**The recovery agent files a report**, one per bug however many links hit it (`import_bugs`). It has the platform, the kind of error and the places in our files. An error's message goes along only when it has one of a few fixed shapes that JavaScript itself writes. The link, the page's text and the cook never do (`bugReport.ts`). When the site or a provider refused or was slow, or nothing says where it broke, there is no report, and the case waits for a person as before.

**A job on GitHub takes one bug every 6 hours**, at most 3 a day (`fix-import-bugs.yml`). Its parts are separate jobs, so none has more than it needs:

| Job | Does | Can reach |
| --- | --- | --- |
| take, close | Gets the bug, and writes down how it ended | our server |
| fix | The coding agent (Claude Code, Opus 5.6) writes a test and a fix | the code and the model |
| check | Runs our rules and all Edge Function tests on the fix | the code |
| propose | Opens the pull request and starts the usual checks | the repository; runs nothing the agent wrote |

**What a fix must be** is checked by code from master, not by the agent's instructions: only where imports are read (`_shared/extraction`, `_shared/recipes`, `_shared/llm`, `extract-recipe`), at most 10 files and 400 lines, no imports from outside, with a test that fails without the fix.

**Every fix waits for a person.** The job can't merge. The pull request says what broke in plain words, what the agent wasn't sure of, and whether it changed old tests. After merging, "Look again" on the case gets the cook their recipe.

**The server knows the job by a token GitHub signs**, which names the repository, the workflow file and master (`githubJob.ts`). There is no shared secret to store.

**Cost:** $3 a bug at most, on an OpenRouter key of its own with a monthly limit. Without the key the job is off.

## Options we didn't take

- **Merging, or publishing a phone update, by itself.** With no staging, one wrong fix breaks imports for everyone. The bugs it gets are all in server code, so a merge is enough and no phone update is needed.
- **Giving the agent the link or the page.** It would make more bugs fixable. But the page's text could steer an agent that writes our code, and the link is something a cook tried, in a public repository.
- **Starting the job from our server.** That needs a GitHub token on the server that can write to the repository. Asking every 6 hours needs none.

## Consequences

- A bug that only shows with a certain page's content may end as "cannot". The note then says what a person should look at.
- An import that ran out of memory leaves no trace, so it isn't reported.
- Line numbers in the report are of the compiled file. The agent is told to go by function names.
- Checks don't start by themselves on a pull request opened by a job, so the job starts them.
- A bug that comes back two weeks after it was closed is taken again.
- If the repository or the workflow file is renamed, change `githubJob.ts` too.
