# Security Specification — Volt Vogue 20 Cloud Diagnostics & Recovery

## Data Invariants
1. Every document across `/users`, `/bikes`, `/locationPings`, `/securityCommands`, `/diagnosticLogs`, and `/linkedDevices` belongs exclusively to a single verified Gmail user (`request.auth.uid` with `request.auth.token.email_verified == true`).
2. Child records (`locationPings`, `securityCommands`, `diagnosticLogs`, `linkedDevices`) cannot be created without a valid `bikeId` that exists in `/bikes/{bikeId}` and is owned by `request.auth.uid`.
3. `ownerId`, `bikeId`, and `createdAt` are immutable after document creation.
4. All server timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
5. `securityCommands` reach terminal lock once `status == 'ACKNOWLEDGED'` and cannot be reverted.
6. Every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars) and every string/number field enforces explicit type and range/size bounds.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Email Spoof**: Write `/bikes/bike-1` with `email_verified: false`.
2. **Cross-User PII Read**: Non-owner `get` on `/users/{otherUid}`.
3. **Owner Spoofing on Create**: Create `/bikes/bike-2` with `ownerId: "victim-uid"` while signed in as `"attacker-uid"`.
4. **Shadow Ghost Field Injection**: Create `/bikes/bike-3` containing extra key `"isAdmin": true`.
5. **Orphaned Location Ping**: Create `/locationPings/ping-1` referencing non-existent or another user's `bikeId`.
6. **Blanket Collection Scrape**: List `/locationPings` without filtering `ownerId == request.auth.uid`.
7. **ID Poisoning**: Create `/bikes/../../../etc/passwd` or 200-char document ID.
8. **Timestamp Backdating**: Create `/diagnosticLogs/log-1` with client-forged `createdAt` != `request.time`.
9. **Immutable Field Hijack**: Update `/bikes/bike-1` attempting to mutate `ownerId` or `createdAt`.
10. **Value Poisoning**: Update `/bikes/bike-1` setting `lockState: "INVALID_STATE"` or `lastLat: 999`.
11. **Terminal State Reversal**: Update `/securityCommands/cmd-1` from `status: "ACKNOWLEDGED"` back to `"QUEUED"`.
12. **Resource Exhaustion / Denial of Wallet**: Create `/diagnosticLogs/log-2` with a 50KB `faultHypothesis` string exceeding 1500 chars.
