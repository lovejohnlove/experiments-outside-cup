# Reposcan

An Aikido-style GitHub repository picker and scan dashboard, built as a React app.

## What it does

- Enter any GitHub username and it lists that account's public repositories live via the GitHub REST API (unauthenticated, read-only, no sign-in).
- Select individual repositories or all of them.
- A simulated scan engine runs SCA, SAST, Secrets, Licenses, IaC and Malware stages with animated progress, then shows mock findings ranked by severity (critical / high / medium / low), filterable by severity.

## Limits (by design)

- Only **public** repositories are visible; listing private repos requires a GitHub token or the real GitHub App OAuth flow.
- The findings are demo data, not a real scanner. A production version needs a real scan engine (dependency advisories, static analysis, secret regexes).

## Run

Drop `App.tsx` into any React + Tailwind project as the root component.
