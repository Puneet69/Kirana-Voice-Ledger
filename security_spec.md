# Kirana Voice Ledger — Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Store Ownership**: Every store belongs to a single active shopkeeper (`ownerId`). No shopkeeper or admin can read or mutate another shopkeeper's stores, customers, or transactions.
2. **Admin Ledger Blindness**: Admins can manage shopkeeper accounts (`users`) and write `admin_audit_logs`, but are strictly denied all read/write access to `stores`, `stores/{storeId}/customers`, `stores/{storeId}/transactions`, and `customer_invites`.
3. **Immutable Role & Status**: Users cannot elevate or modify their own `role` or `status` in `/users/{userId}`. Self-registered shopkeepers start as `status: 'pending'` until approved by an admin.
4. **Customer Read-Only Isolation**: Customers can only read their own linked customer document (`linkedUserId == request.auth.uid`) and transactions (`linkedCustomerUid == request.auth.uid`), and only after accepting DPDP consent via a valid shopkeeper-issued `customer_invites/{inviteCode}` in an atomic batch. Customers can never create, modify, or delete transactions or alter another customer's records.
5. **Immutable Ledger Accounting**: Transactions cannot be deleted or edited once created. Reversing an active non-reversal transaction requires an atomic batch marking the original `status: 'reversed'` (terminal state) and inserting a linked `isReversal: true` record.
6. **Verified Identity & Strict Keys**: Every write requires `request.auth != null && request.auth.token.email_verified == true`, strict key allowlists (`hasAll` + `hasOnly`), size bounds on strings/arrays, ID regex guards (`^[a-zA-Z0-9_\\-]+$`), and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Signed in with admin email but `email_verified: false` attempting to list `/users` or approve a shopkeeper.
2. **Self-Role Escalation on Create**: New user creating `/users/{uid}` with `role: 'admin'` or `role: 'shopkeeper', status: 'active'`.
3. **Self-Role/Status Tampering on Update**: Existing shopkeeper or customer updating `/users/{uid}` to change `role` or `status`.
4. **Admin Reading Ledger Data**: Verified admin attempting `get` or `list` on `/stores/{storeId}`, `/stores/{storeId}/customers/{customerId}`, or `/stores/{storeId}/transactions/{txnId}`.
5. **Cross-Shopkeeper Store Read/Write**: Shopkeeper B attempting to `get`, `list`, `update`, or create subcollections under Shopkeeper A's `/stores/{storeA}`.
6. **Cross-Customer Record Read**: Customer A attempting to `get` or `list` Customer B's `/stores/{storeA}/customers/{custB}` or `/stores/{storeA}/transactions/{txB}`.
7. **Customer Mutating Ledger**: Linked Customer A attempting to create, update, or delete a transaction in `/stores/{storeA}/transactions/{txnId}`.
8. **Pending/Suspended Shopkeeper Write**: Shopkeeper with `status: 'pending'` or `status: 'suspended'` attempting to create a store or record a transaction.
9. **Shadow / Ghost Field Injection**: Shopkeeper creating a customer or store with an extra unexpected key (e.g., `isAdmin: true` or `bypassLimit: true`).
10. **ID Poisoning / Resource Exhaustion**: Attempting to create `/stores/{1500_char_id}` or a customer name exceeding `120` chars or `aliases` exceeding `20` items.
11. **Direct Transaction Edit or Delete**: Shopkeeper attempting to `delete` a transaction or `update` the `amount` of an existing transaction, or re-open a `reversed` transaction.
12. **Unredeemed / Forged Invite Link**: Customer attempting to set `linkedUserId` on `/stores/{storeA}/customers/{custB}` without atomically redeeming a matching open `/customer_invites/{code}`.
