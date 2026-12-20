# Release checklist

**Hold release.** The distribution signature and physical coverage remain open.

- [x] TypeScript, Expo lint, 171 JavaScript tests, 62 Kotlin checks and 3,072 simulated pane combinations
- [x] Four APK checker unit tests
- [ ] Confirm production signing certificate against the distribution fingerprint
- [ ] Repeat all required Samsung routes on the exact distribution artifact, including PiP and mixed panes
- [ ] Complete real payment compatibility checks with owner supervision and no transactions
- [ ] Validate cross-account consent, RLS and direct API grants on an isolated Supabase instance
- [ ] Verify automatic relocking after restart, midnight, timezone change, process recreation and permission loss
- [ ] Verify battery, background reliability, release performance and upgrade rollback with preserved data
- [ ] Resolve and repeat all failed and partial cases before publication
