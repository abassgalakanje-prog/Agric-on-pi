# Security Specification & Threat Model: AgriPi Wholesale Exchange

## 1. Data Invariants & Master Source of Truth

1. **Identity & PII Isolation (`users/{userId}`)**:
   - User profiles store private account metadata (`phone`, `piWalletAddress`, `piUsername`).
   - Only the owning authenticated user (`request.auth.uid == userId`) or a verified administrator may read or update `users/{userId}`. Blanket reads across `users` are strictly prohibited.
2. **Producer & Distributor Directory (`producers/{producerId}`)**:
   - Public storefront profiles contain zero PII (no phone numbers, emails, or street addresses).
   - Non-admin users can only create profiles with `ownerId == request.auth.uid` and `verificationStatus == 'pending'`, attaching optional `businessRegNumber` and `kycDocs` (`/api/uploads/upl_*`). Clients cannot self-promote `verificationStatus` to `'verified'` or set admin review fields (`verificationNotes`, `reviewedByName`, `reviewedAt`). Only verified admins (`isAdmin()`) can transition `verificationStatus` to `'verified'` or `'rejected'`; rejected partners may update their registration/KYC docs and resubmit to `'pending'`.
3. **Harvest Lots & Catalog Listings (`listings/{listingId}`)**:
   - Only verified authenticated producers/suppliers can publish marketplace listings across Foods (`Grains & Cereals`, `Fresh Produce`, `Root & Tubers`, `Cash Crops`), `Finished Products`, and `Farm Inputs`, and `farmerId` must equal `request.auth.uid`.
   - `category` and `imageKey` are strictly constrained to allowlisted blueprint enums.
   - Public reads (`get` and `list`) are restricted to `status in ['active', 'sold_out']`; `paused` listings remain private to the owning farmer or admin.
   - Non-owners cannot arbitrarily alter listing prices, metadata, or stock. Buyers may only deduct `availableKg` (and flip `status` to `'sold_out'` when `availableKg == 0`) inside an atomic transaction/batch that simultaneously creates a matching `orders/{lastOrderId}` document (`getAfter` + `!exists` replay protection), and buyers/farmers may only restore `availableKg` when atomically transitioning that referenced order to `'cancelled'` or `'refunded'`.
4. **Wholesale Orders & Pi Mainnet Escrow (`orders/{orderId}`)**:
   - An order cannot exist without referencing an existing `listings/{listingId}` document verified via `exists()`.
   - Orders must initialize with `buyerId == request.auth.uid`, `status == 'pending_pi_payment'`, and empty `piPaymentId` / `piTxId`.
   - `quantityKg`, `unitPricePi`, and `totalPi` are immutable once the contract is created.
   - State machine transitions are strictly enforced per participant tier:
     - `pending_pi_payment` -> `escrow_funded` (buyer only, requires non-empty `piPaymentId` and `piTxId`)
     - `escrow_funded` -> `in_transit` (farmer only)
     - `in_transit` (or `escrow_funded` when `farm_pickup`) -> `delivered` (buyer only via manual release; or buyer / assigned local distributor via Order QR scan when `verifiedReleaseCode` matches the immutable `escrowReleaseCode` on `escrow_funded` or `in_transit`). Live `'sandbox'` and `'mainnet'` contracts require a completed server-side A2U `producer_release` payout (`piPayoutPaymentId`, `piPayoutTxId`, `piPayoutRecipientUid`, `piPayoutAmountPi`).
     - `escrow_funded` or `in_transit` -> `disputed` (buyer or farmer, requires `disputeReason`)
     - `disputed` -> `delivered` (buyer only; resolves dispute & releases A2U escrow payout)
     - `escrow_funded` or `disputed` -> `refunded` (farmer only; approves A2U `buyer_refund` payout back to buyer and restores listing tonnage)
     - `pending_pi_payment` -> `cancelled` (buyer or farmer)
   - Terminal states (`delivered`, `refunded`, `cancelled`) are locked against all non-admin mutations. `farmerPiUid` on an order may only match the authoritative `farmerPiUid` on the source listing at creation or be updated by the owning `farmerId`.
5. **Temporal Integrity & Path Hardening**:
   - All document IDs are guarded by `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
   - `createdAt` and `updatedAt` must match `request.time` on creation; `createdAt` is immutable on update and `updatedAt` must match `request.time`.
6. **Participant-Scoped Trade Chats & RFQ Quotes (`chats/{chatId}` & `chats/{chatId}/messages/{messageId}`)**:
   - Chat threads bind fixed two-party participant IDs (`participantAId`, `participantBId`) which cannot be mutated after creation.
   - Only `participantAId`, `participantBId`, or an admin may read a thread or query its messages (`list` rules check `resource.data` without `get()`/`exists()` calls).
   - Message writes validate `senderId == request.auth.uid` and verify parent thread membership via `get(/databases/.../chats/$(chatId))`.
   - Standard text messages are immutable for non-admins. Structured `rfq_quote` messages enforce term immutability (`listingId`, `farmerId`, `buyerId`, `quantityKg`, `unitPricePi`, `listedUnitPricePi`, `totalPi`, `logisticsMode`, `escrowInspectionHours`, `notes`) after creation and only allow authorized state transitions:
     - Recipient accepts, declines, or counters an `'open'` quote (`'open'` -> `'accepted' | 'declined' | 'countered'`; sender cannot self-accept).
     - Sender withdraws an `'open'` quote (`'open'` -> `'declined'`).
     - Buyer converts a seller-approved quote (`'accepted'` by `farmerId`, or `'open'` proposed by `farmerId`) -> `'converted'` in an atomic transaction/batch paired with creating the matching `orders/{orderId}` (`rfqChatId`, `rfqMessageId`) and deducting `listings/{listingId}.availableKg`.
7. **Distributor Ratings & Reviews (`reviews/{reviewId}`)**:
   - Publicly readable zero-PII feedback linked 1:1 with a delivered wholesale order (`reviewId == 'review-' + orderId`).
   - Creation verifies via `get(/databases/.../orders/$(orderId))` that `farmerId == request.auth.uid`, `status == 'delivered'`, `logisticsMode == 'local_distributor'`, and `distributorName` / `orderNumber` match the authoritative order.
   - `rating` must be an integer `1..5`; reviews are immutable for non-admins to protect rating integrity.
8. **Settled Commodity Trade Price Feed (`marketPriceHistory/{tradeId}`)**:
   - Publicly readable zero-PII ledger of settled wholesale trade prices linked 1:1 with a delivered order (`tradeId == 'trade-' + orderId`).
   - Creation verifies via `get(/databases/.../orders/$(orderId))` that `order.status == 'delivered'`, the actor is an order participant (`buyerId`, `farmerId`, or `deliveryConfirmedByUid`) or admin, and `orderNumber`, `listingId`, `cropName`, `quantityKg`, `unitPricePi`, and `totalPi` match the settled contract verbatim.
   - Records are immutable for non-admins (`allow update, delete: if isAdmin()`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on Listing Create**: Setting `farmerId` to another user's UID -> `PERMISSION_DENIED`.
2. **Self-Verification Privilege Escalation**: Creating a `producers/{id}` doc with `verificationStatus: 'verified'` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on User Update**: Updating `users/{uid}` with an unexpected ghost key `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` + `isValidUserProfile`).
4. **Unverified Email Bypass**: Attempting any write with `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
5. **PII Blanket Read**: Calling `get` or `list` on `/users` for another user's `userId` -> `PERMISSION_DENIED`.
6. **Orphaned Order Creation**: Creating an order pointing to a non-existent `listingId` -> `PERMISSION_DENIED` (`exists()` check).
7. **Order State Shortcutting**: Buyer attempting to create an order directly with `status: 'delivered'` or jump from `pending_pi_payment` to `delivered` -> `PERMISSION_DENIED`.
8. **Terminal State Tampering**: Attempting to mutate an order whose `status` is already `'delivered'` or `'cancelled'` -> `PERMISSION_DENIED`.
9. **Competitor Listing Griefing**: Non-owner attempting to set `availableKg: 0` or `status: 'paused'` on another farmer's listing -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Creating a document with a 500-character or slash-injected document ID -> `PERMISSION_DENIED` (`isValidId()`).
11. **Client Timestamp Forgery**: Creating a listing, order, chat message, or review with a backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
12. **Unscoped Order / Chat Scraping**: Executing `list` on `/orders` or `/chats` without filtering by participant UID -> `PERMISSION_DENIED` (`resource.data` check).
13. **Cross-Thread Chat Injection**: Writing a message under `/chats/{chatId}/messages/{msgId}` with spoofed `participantAId` or non-participant `senderId` -> `PERMISSION_DENIED` (`get()` Master Gate).
14. **Premature / Duplicate Distributor Review**: Attempting to review a distributor before `order.status == 'delivered'`, for a `farm_pickup` order, or with an arbitrary non-1:1 `reviewId` -> `PERMISSION_DENIED` (`get()` Master Gate).
15. **Forged or Unauthorized QR Delivery Confirmation**: Attempting to confirm delivery via `qr_scan` as a non-assigned user or with a mismatched `verifiedReleaseCode` -> `PERMISSION_DENIED`.
16. **A2U Payout Bypass or Recipient Hijack**: Attempting to close a live `'sandbox'`/`'mainnet'` order as `'delivered'` without completed `piPayoutPaymentId`/`piPayoutTxId`, or injecting a buyer-chosen `farmerPiUid` not present on the farmer's listing -> `PERMISSION_DENIED`.
17. **Untrusted / XSS Media URL Injection**: Attempting to persist `javascript:`, `data:`, or external URLs inside `harvestPhotos`, `inspectionDocs`, `disputeEvidence`, `proofOfDeliveryPhotos`, or `proofOfDeliverySignatureUrl` -> `PERMISSION_DENIED` (`isValidUploadUrl()` / `isValidSignatureUrl()`).
18. **Media Array Flooding**: Exceeding the max 3–4 verified attachment bounds on listings or orders -> `PERMISSION_DENIED` (`isValidMediaList()`).
19. **KYC Self-Approval or Review Tampering**: Partner owner updating `producers/{id}` to `verificationStatus: 'verified'` or setting `reviewedByName` / `verificationNotes` -> `PERMISSION_DENIED`.
20. **Forged Dispute Escalation Impersonation**: Setting `disputeEscalated: true` with `disputeEscalatedByUid != request.auth.uid` or setting `disputeArbitratedBy` as a non-admin -> `PERMISSION_DENIED`.
21. **RFQ Self-Acceptance / Lowball Escrow Bypass**: Buyer sending a lowball `rfq_quote` and attempting to self-accept (`respondedByUid == buyerId`) or create an RFQ-linked escrow order without the farmer's approval -> `PERMISSION_DENIED`.
22. **RFQ Quote Price Mutation After Acceptance**: Altering `quote.unitPricePi` or `quote.quantityKg` while updating `quote.status` -> `PERMISSION_DENIED` (`isRfqTermsUnchanged()`).
23. **Fake Settled Trade Injection**: Creating `marketPriceHistory/trade-fake` without a matching `'delivered'` order in `/orders` -> `PERMISSION_DENIED` (`exists()` + `status == 'delivered'` Master Gate).
24. **Settled Trade Price Spoofing**: Recording a `marketPriceHistory/trade-{orderId}` document whose `unitPricePi`, `quantityKg`, or `totalPi` differs from the settled order -> `PERMISSION_DENIED`.
25. **Buyer / Outsider Waypoint Forgery**: Attempting to create `/orders/{orderId}/trackingEvents/{eventId}` or mutate cold-chain summary fields as a buyer or non-participant -> `PERMISSION_DENIED` (`canWriteOrderTracking()`).
26. **Terminal Shipment Telemetry Tampering**: Logging new waypoints or cold-chain readings after an order reaches `'delivered'`, `'refunded'`, or `'cancelled'` -> `PERMISSION_DENIED`.

9. **Live Shipment Waypoints & Cold-Chain Telemetry (`orders/{orderId}/trackingEvents/{eventId}`)**:
   - Participant-scoped read (`get`, `list`): Buyer, Farmer, Assigned Local Distributor (`distributorOwnerId` or matching `distributorName`), or Admin.
   - Append-only creation (`create`): Producer (`farmerId`), Assigned Local Distributor, or Admin while parent `orders/{orderId}.status` is `'escrow_funded'`, `'in_transit'`, or `'disputed'`.
   - Parent order tracking summary updates (Action 11) are restricted to `canWriteOrderTracking(existing())` with strict bounds on coordinates, temperatures (`-50..80 °C`), humidity (`0..100 %`), and carrier identifiers, leaving `status` and contract terms immutable.

