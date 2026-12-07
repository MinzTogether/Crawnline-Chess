# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Default-Deny Global Safety Net**: All unmapped paths under `/databases/{database}/documents/{document=**}` deny all reads and writes unconditionally.
2. **Verified Identity & Ownership**:
   - Every access to `/users/{userId}` and `/users/{userId}/matches/{matchId}` requires an authenticated user with `request.auth != null`, `request.auth.uid != null`, `request.auth.token.email_verified == true` (`isVerifiedUser()`), and `request.auth.uid == userId` (`isOwner(userId)`).
   - Path variables `{userId}` and `{matchId}` must satisfy `isValidId()` (`size() >= 1 && size() <= 128 && matches('^[a-zA-Z0-9_\\-]+$')`).
   - Client email registration (`registerWithEmail`) sends a verification link via `sendEmailVerification` and gates Firestore synchronization until `emailVerified == true` (refreshable via `reload(user)` + `getIdToken(true)`).
3. **Master Gate (Relational Sync)**:
   - Every single-document access (`get`, `create`, `update`, `delete`) in `/users/{userId}/matches/{matchId}` requires the parent `/users/{userId}` document to exist (`exists(/databases/$(database)/documents/users/$(userId))`) and belong to `request.auth.uid` (`get(/databases/$(database)/documents/users/$(userId)).data.uid == request.auth.uid`).
4. **Validation Blueprints, Strict Key Allowlisting & Actual Enum Enforcement**:
   - `isValidUserAccount(data, userId)` enforces exact required/allowed keys (56 keys including all 9 dedicated UI animation fields), string length limits, explicit enum membership (`in [...]`) for all 12 account enums (`appTheme`, `appIcon`, `boardTheme`, `pieceStyle`, `language`, `animationLevel`, `pieceAnimationType`, `captureEffect`, `animationEasing`, `uiAnimationLevel`, `uiTransitionStyle`, `soundPack`), numeric boundaries (`uiSpeedMultiplier` in `[0.4, 2.0]`, `uiStaggerDelayMs` in `[0, 90]`, `uiMicroLiftPx` in `[0, 6]`), and `data.uid == request.auth.uid && data.uid == userId`.
   - `isValidSavedMatchRecord(data, userId, matchId)` enforces exact required/allowed keys, string length limits (including `pgn.size() <= 20000`), explicit enum membership (`in [...]`) for `result` and `userSide`, numeric boundaries, and `data.uid == request.auth.uid && data.uid == userId && data.id == matchId`.
5. **Immortal Fields & Server Timestamps**:
   - On `create`, `createdAt == request.time` and `updatedAt == request.time`.
   - On `update`, `createdAt == existing().createdAt`, `uid == existing().uid`, and `updatedAt == request.time`.
6. **Secure List Queries**:
   - `allow list` on `/users/{userId}/matches/{matchId}` enforces `isOwner(userId) && existing().uid == request.auth.uid` without `get()`/`exists()` inside `list`.
   - Client queries against `/users/{userId}/matches` MUST include `where('uid', '==', uid)` and `limit(MAX_SAVED_MATCHES * 2)` (using Firestore's single-field index on `uid` without requiring a composite index on `uid + sortOrder`), sorting by `sortOrder` descending client-side and pruning any remote documents beyond `MAX_SAVED_MATCHES`.
7. **Client LocalStorage Partitioning & Explicit Guest Migration Consent**:
   - LocalStorage keys for profile, preferences, and matches are partitioned by Firebase UID (`__uid_${uid}` vs base guest keys when signed out).
   - Signing out or switching accounts never seeds the next account from the previous account's data.
   - Guest partition data is only merged into a signed-in account when the user explicitly consents via the Guest Data Migration prompt.

## 2. The "Dirty Dozen" Payloads

1. **Unauthenticated Write (`dirty_01_unauth_user_create`)**: Attempt to create `/users/user_1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write (`dirty_02_unverified_email`)**: Attempt to create `/users/user_1` with `email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-User Profile Read (`dirty_03_cross_user_read`)**: Authenticated `user_2` attempts `get` on `/users/user_1` -> `PERMISSION_DENIED`.
4. **UID Spoofing on User Create (`dirty_04_uid_spoof`)**: `user_1` attempts to create `/users/user_1` with payload `uid: "user_2"` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost Field Injection (`dirty_05_shadow_field`)**: `user_1` attempts to update `/users/user_1` with an extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Oversized Bio / Denial-of-Wallet String (`dirty_06_oversized_bio`)**: `user_1` attempts to update `/users/user_1` with a 1,000-character `bio` (max 240) -> `PERMISSION_DENIED`.
7. **Invalid Avatar Color Regex (`dirty_07_invalid_color_regex`)**: `user_1` attempts to set `avatarColor: "javascript:1"` -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp (`dirty_08_forged_timestamp`)**: `user_1` attempts to update `/users/user_1` with a past/future `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable `createdAt` Tampering (`dirty_09_mutate_created_at`)**: `user_1` attempts to modify `createdAt` during an update on `/users/user_1` -> `PERMISSION_DENIED`.
10. **Orphaned Match Create Without Parent User (`dirty_10_orphan_match`)**: `user_1` attempts to create `/users/user_1/matches/match_1` when `/users/user_1` does not exist -> `PERMISSION_DENIED`.
11. **Match ID Mismatch Poisoning (`dirty_11_match_id_mismatch`)**: `user_1` attempts to create `/users/user_1/matches/match_1` with `id: "match_other"` -> `PERMISSION_DENIED`.
12. **Cross-User Match List Scraping (`dirty_12_cross_user_match_list`)**: `user_2` attempts to `list` `/users/user_1/matches` -> `PERMISSION_DENIED`.
