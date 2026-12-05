# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Default-Deny Global Safety Net**: All unmapped paths under `/databases/{database}/documents/{document=**}` deny all reads and writes unconditionally.
2. **Verified Identity & Ownership**:
   - Every access to `/users/{userId}` and `/users/{userId}/matches/{matchId}` requires an authenticated user with `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
   - Path variables `{userId}` and `{matchId}` must satisfy `isValidId()` (`size() >= 1 && size() <= 128 && matches('^[a-zA-Z0-9_\\-]+$')`).
3. **Master Gate (Relational Sync)**:
   - Every document in `/users/{userId}/matches/{matchId}` requires the parent `/users/{userId}` document to exist (`exists(/databases/$(database)/documents/users/$(userId))`) and belong to `request.auth.uid` (`get(/databases/$(database)/documents/users/$(userId)).data.uid == request.auth.uid`).
4. **Validation Blueprints & Strict Key Allowlisting**:
   - `isValidUserAccount(data, userId)` enforces exact required/allowed keys, string length limits, enum constraints, numeric boundaries, and `data.uid == request.auth.uid && data.uid == userId`.
   - `isValidSavedMatchRecord(data, userId, matchId)` enforces exact required/allowed keys, string length limits (including `pgn.size() <= 20000`), enum constraints, numeric boundaries, and `data.uid == request.auth.uid && data.uid == userId && data.id == matchId`.
5. **Immortal Fields & Server Timestamps**:
   - On `create`, `createdAt == request.time` and `updatedAt == request.time`.
   - On `update`, `createdAt == existing().createdAt`, `uid == existing().uid`, and `updatedAt == request.time`.
6. **Secure List Queries**:
   - `allow list` on `/users/{userId}/matches/{matchId}` enforces `isSignedIn() && isVerifiedUser() && request.auth.uid == userId && resource.data.uid == request.auth.uid` without `get()`/`exists()` inside `list`.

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
