# Pantry Claims — Design

Status: agreed design, 2026-12-31. Milestones 1 and 2 implemented and verified.

## Goal

Registered users can claim a pantry. Once an admin approves the claim, the user
can submit updates to that pantry; each update goes live only after an admin
approves it.

## Rules

**Claims**

- A pantry can have several approved claimants. They are not told about each
  other, and the public page shows no "claimed" badge.
- Required on the form: relationship to the pantry, job title, contact phone,
  explanation. No file upload.
- The admin sees a hint when the account's email domain matches the pantry's
  website.
- One pending or approved claim per user per pantry. A rejected or ended claim
  can be followed by a new one. Limit: 10 claims per user per 24 hours.
- Submitting a pantry through "Add a Pantry" does not grant a claim.
- An admin can revoke a claim (reason required, emailed). A user can give up
  their own claim or withdraw a pending one.
- When a claim ends, that user's pending update is voided. Updates already live
  stay.

**Updates**

- Editable: name, address, phone, email, website, about, contact name, notes,
  hours, and services (including adding and removing them). Closing a pantry is
  not supported; users go through Contact.
- One pending update per user per pantry; the user can edit or withdraw it.
  Limit: 30 submissions per user per 24 hours, edits included.
- If the live pantry changed after the user opened the form, submitting returns
  409 and the user reloads.
- The admin sees only the changed fields, old next to new, and approves or
  rejects the update as a whole. The admin can't edit it.
- Rejecting requires a message: the reason, or what to change. It is emailed,
  and the user can reopen the update prefilled, fix it and resubmit.
- Only changed fields are written. If a field's live value changed after the
  update was submitted, the admin sees a conflict warning with the live value;
  approving overwrites it.

**Crawler**

- A pantry with at least one approved claim is not crawled.
- When its last claim ends, it rejoins the crawl queue if it has a website.

## Data model

| Collection | Key contents |
|---|---|
| `pantry_claims` | `pantryId`, pantry name, `userEmail`, form fields, `latestUpdateId`, `status` (`pending` / `approved` / `rejected` / `withdrawn` / `released` / `revoked`), reviewer, reason, timestamps, email outcome |
| `pantry_updates` | `pantryId`, `claimId`, `userEmail`, changed fields with base and proposed values, `serviceSources`, `revision`, `status` (`pending` / `approved` / `rejected` / `withdrawn` / `void`), reviewer, message, timestamps, email outcome |

- `latestUpdateId`: the claim's newest update, the only one that can be pending.
- `serviceSources`: for each proposed service, its index in the base list; null
  when new.
- `PantryDocument.claimed`: true while an approved claim exists.
- `UserDocument.hasClaims`: set with the user's first claim, never unset. Served
  by `/auth/me` from the cached profile, so the menu never queries claims.
- `FieldSource` gains `claimant`; `PantryChangeDocument` gains `updateId`.
- `EditTarget` gains `services` (the whole list), so adding or removing a
  service is logged and reverted as one change.
- Indexes: `(status, createdAt desc)` and `(userEmail, createdAt desc)` on both
  collections.

## Writing an approved update

- One transaction, through the existing `planFieldUpdates` /
  `writeFieldUpdates` / `writeAddressUpdate`, so it appears in the change log
  and can be reverted.
- A changed address is geocoded first; failure returns 422 and applies nothing.
  The admin page warns when the address can't be geocoded.
- `revision` and the pantry's `updatedAt` are checked: if either moved since the
  admin opened the page, 409 and reload.
- Existing services keep the stored fields the form doesn't show.
- The pantry's `services.*` field mappings point at services by index. They are
  deleted when services are added, removed or reordered, or when the live
  services changed after the update was submitted.
- Name and city/state changes leave the browse index stale until the sitemap
  tool is re-run, as with admin edits.

## Crawler changes

- Approving a claim sets `claimed` and deletes `lastCrawledAt`.
- `select.ts` skips claimed pantries, including `--pantry` runs and
  `sync-queue`. They still count when checking for sites shared by several
  pantries.
- `pipeline.ts` rechecks `claimed` before writing, for claims approved mid-run.
- `writeFieldUpdates` doesn't queue a claimed pantry when its website changes.
- Crawler review items already pending stay; their page shows a "claimed" note.

## API

| Route | Guard |
|---|---|
| `GET /claims`, `POST /claims`, `DELETE /claims/:id` | `requireAuth` |
| `GET` / `PUT` / `DELETE /claims/:id/update` | `requireAuth`, own approved claim |
| `GET /admin/claims`, `GET /admin/claims/:id`, `POST …/approve`, `…/reject`, `…/revoke`, `…/resend-email` | `requireAdmin` |
| `GET /admin/pantry-updates`, `GET /admin/pantry-updates/:id`, `POST …/approve`, `…/reject`, `…/resend-email` | `requireAdmin` |

## Emails

| Event | User | Admin |
|---|---|---|
| Claim submitted | ✓ | ✓ |
| Claim approved / rejected / revoked | ✓ | |
| Update submitted | ✓ | ✓ |
| Update approved / rejected | ✓ | |

- User emails go to the account email. Editing or withdrawing an update,
  withdrawing or giving up a claim, and voiding an update send nothing.
- The admin address comes from `ADMIN_NOTIFY_EMAIL` (`apps/api/.env`; in prod,
  a GitHub secret written by `deploy.yml`). Unset: logged and skipped.
- A failed email never undoes the action. Decision emails that weren't sent
  can be resent from the admin.

## Web

- **Pantry page:** a card in the right sidebar, directly under Contact: "Do you
  run this pantry?" with a **Claim this pantry** button. Signed-out users get
  the sign-in modal on the claim page. The card is the same for everyone and never shows
  claim status; claiming again points to My Pantries.
- **My Pantries** (`/my-pantries`), in the avatar menu only for users who have
  ever submitted a claim: claims with status, update history, rejection messages,
  and the entry to updating a pantry. The rejection email also links to the
  update form.
- Claim form: `/pantries/:id/claim`. Update form: `/my-pantries/:claimId/edit`,
  sharing fields with Add a Pantry.

## Admin

- New **Claims** and **Pantry updates** pages with lists (pending, approved,
  rejected, ended) and detail views, following the Submissions pages.
- The pantry page lists its approved claimants, each linking to the claim page,
  where it can be revoked.
- The change log links each claimant change to its update.

## Milestones

1. Claims end to end: submit, review, revoke, emails, crawler exclusion.
2. Updates end to end: edit form, review, apply, revert, emails.
