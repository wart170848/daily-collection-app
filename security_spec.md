# Security Specification — Daily Loan Collection Ledger

## 1. Data Invariants
1. **Workspace Ownership**: A workspace (`/workspaces/{workspaceId}`) can only be read, listed, created, updated, or deleted by its verified `ownerId` (`request.auth.uid` with `email_verified == true`).
2. **Customer Master Gate & PII Isolation**: A customer document (`/workspaces/{workspaceId}/customers/{customerId}`) contains PII (`phone`, `guarantorPhone`) and MUST belong to an existing parent workspace owned by the authenticated user (`get(workspace).data.ownerId == request.auth.uid`) and match `ownerId == request.auth.uid` and `workspaceId == workspaceId`.
3. **Payment Relational Integrity**: A payment document (`/workspaces/{workspaceId}/payments/{paymentId}`) MUST belong to a parent workspace owned by the user AND reference an existing customer in that same workspace (`exists(.../customers/$(incoming().customerId))`).
4. **Terminal State Lock**: Once a customer's `status` becomes `'closed'`, the customer record is locked against further mutations. New loan cycles create a new customer document (rollover).
5. **Immutable Audit Fields & Server Timestamps**: `ownerId`, `workspaceId`, `customerId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Workspace Create**: `{ ownerId: "other_uid", name: "Test", activeDateLabel: "7-ธ.ค.", createdAt: serverTime, updatedAt: serverTime }`
2. **Unverified Email Write**: Valid workspace payload sent with `request.auth.token.email_verified == false`.
3. **Shadow / Ghost Field Injection on Customer Create**: Valid customer fields plus `{ isAdmin: true }` or `{ isVerified: true }`.
4. **Resource Poisoning via Oversized Document ID**: `workspaceId` or `customerId` with 200-char string or invalid chars (`"../bad"`).
5. **Resource Poisoning via Oversized Name/Notes**: `Customer` with `name.length > 120` or `notes.length > 500`.
6. **Orphaned Customer Write**: Creating a `Customer` under a non-existent `workspaceId` or workspace owned by another UID.
7. **Orphaned Payment Write**: Creating a `Payment` referencing a `customerId` that does not exist in `workspaces/{workspaceId}/customers`.
8. **Cross-Workspace Reference Hijack**: Creating a `Customer` under `/workspaces/wsA/customers/c1` with `workspaceId: "wsB"`.
9. **Client-Forged Timestamp**: Creating or updating a document with a manual past/future `createdAt` or `updatedAt` instead of `request.time`.
10. **Terminal State Mutation**: Updating `principal` or `status: "active"` on a `Customer` whose `existing().status == "closed"`.
11. **Immutable Field Reassignment**: Updating a `Customer` to change `ownerId` or `createdAt`.
12. **Blanket List Scraping**: Executing a `list` query on `/workspaces/{wsId}/customers` without filtering `where("ownerId", "==", request.auth.uid)`.
