Deploy CISS Workforce to Firebase App Hosting (Vercel is retired).

Steps:
1. Run `npm run typecheck` to verify no type errors
2. Run `npm run lint` to check for lint issues
3. Run `npm run build` to verify production build succeeds
4. If all pass, push to `main` — App Hosting rolls out automatically for the GitHub-connected backend `ciss-workforce`
5. Check rollout status: `firebase apphosting:rollouts:list ciss-workforce --project ciss-workforce`

Rules, indexes and storage rules deploy separately:
`firebase deploy --only firestore:rules,indexes,storage:rules --project ciss-workforce`

Verify: build succeeds, rollout is live at https://cisskerala.site.
