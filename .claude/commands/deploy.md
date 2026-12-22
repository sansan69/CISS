Deploy CISS Workforce to Firebase App Hosting (Vercel is retired).

Steps:
1. Run `npm run typecheck` to verify no type errors
2. Run `npm run lint` to check for lint issues
3. Run `npm run build` to verify production build succeeds
4. If all pass, commit and push to `main` — note: the backend is NOT GitHub-connected, so a push alone does not deploy
5. Deploy from the repo root (local-source deploy): `firebase deploy --only apphosting --project ciss-workforce`
   (firebase.json → apphosting.backendId `ciss-workforce`, rootDir `/`, env from `apphosting.yaml`)
6. Check the rollout: Firebase Console → App Hosting → ciss-workforce → Rollouts
   (or REST `.../projects/ciss-workforce/locations/asia-southeast1/backends/ciss-workforce/rollouts`)

Rules, indexes and storage rules deploy separately:
`firebase deploy --only firestore:rules,indexes,storage:rules --project ciss-workforce`

Verify: build succeeds, rollout is live at https://cisskerala.site.
