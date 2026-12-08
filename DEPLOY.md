# Deploy to production

Looker production serves whatever is on `master` once a deploy is triggered. The safe path is: push the
feature branch, validate it in Looker Development Mode, then fast-forward `master` and deploy.

## 1. Push the branch (PowerShell, from the repo root)

```powershell
cd C:\Users\chris\GitRepos\f5networks_holistic
.\scripts\deploy.ps1
```

That regenerates the LookML, rebuilds the app bundle, commits, and pushes `feature/f5-holistic-dashboard`.

## 2. Validate in Looker (dev mode)

1. Turn on **Development Mode**, then open project **f5networks_holistic**.
2. **Git → Pull from remote**, then switch to the branch `feature/f5-holistic-dashboard`.
3. **Validate LookML**: expect 0 errors.
4. Open the dashboard: `/dashboards/f5networks_holistic::holistic_search_executive`.
5. Open the app: **Applications → F5 · Holistic Search Pulse**
   (or `/extensions/f5networks_holistic::f5_holistic_search_pulse/`).

## 3. Production

Either click **Deploy to Production** in the Looker IDE, or run the terminal route:

```powershell
$env:LOOKER_DEPLOY_SECRET = "<only if the project has a deploy secret>"
.\scripts\deploy.ps1 -Production
```

`-Production` asks you to type `deploy`. It then fast-forwards `master` (no merge commits, no force) and
pushes it. Last, it calls the project's deploy webhook
`https://looker.deptagency.com/webhooks/projects/f5networks_holistic/deploy`.
The webhook needs **Project Settings → Deploy Webhook** on in Looker. If it's off, click
**Deploy to Production** in the IDE after the push.

### Manual equivalent

```powershell
git add -A
git commit -m "F5 Holistic Search: dashboard, metrics layer and Pulse app"
git push -u origin feature/f5-holistic-dashboard
git switch master
git pull --ff-only origin master
git merge --ff-only feature/f5-holistic-dashboard
git push origin master
git switch feature/f5-holistic-dashboard
Invoke-RestMethod -Method Post -Uri "https://looker.deptagency.com/webhooks/projects/f5networks_holistic/deploy"
```

## 4. After deploy (optional, Pulse-style)

To show the app as a dashboard (like DEPT Cross-Client Pulse, dashboard 77), create a user-defined dashboard
with one **Extension** tile pointing at `f5networks_holistic::f5_holistic_search_pulse`. Hide the title, the
tile spacing and the header.
