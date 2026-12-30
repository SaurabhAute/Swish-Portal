# MongoDB schema

Mongoose paths and declared indexes from the final models. ObjectId arrows name the target model. Internal fields are never a public serialization contract. MongoDB also maintains the unique _id index.

## announcements (Announcement)

|Path|Type|Reference|Required|
|---|---|---|---|
|title|String||yes|
|body|String||yes|
|author|ObjectId|User|yes|
|requestId|String|||
|_id|ObjectId|||
|createdAt|Date|||
|updatedAt|Date|||
|__v|Number|||

Indexes

- {"author":1,"requestId":1} unique where {"requestId":{"$type":"string"}}

## campussettings (CampusSettings)

|Path|Type|Reference|Required|
|---|---|---|---|
|key|String|||
|allowedDomains|Array of String|||
|updatedBy|ObjectId|User||
|_id|ObjectId|||
|createdAt|Date|||
|updatedAt|Date|||
|__v|Number|||

Indexes

- {"key":1} unique

## comments (Comment)

|Path|Type|Reference|Required|
|---|---|---|---|
|parentId|ObjectId|Comment||
|requestId|String|||
|postId|ObjectId|Post|yes|
|authorId|ObjectId|User|yes|
|text|String||yes|
|isRemoved|Boolean|||
|_id|ObjectId|||
|createdAt|Date|||
|__v|Number|||

Indexes

- {"postId":1}
- {"authorId":1}
- {"postId":1,"createdAt":1}
- {"postId":1,"isRemoved":1,"createdAt":1}
- {"authorId":1,"requestId":1} unique where {"requestId":{"$type":"string"}}
- {"postId":1,"parentId":1,"createdAt":1,"_id":1}

## follows (Follow)

|Path|Type|Reference|Required|
|---|---|---|---|
|followerId|ObjectId|User|yes|
|followingId|ObjectId|User|yes|
|_id|ObjectId|||
|createdAt|Date|||
|__v|Number|||

Indexes

- {"followerId":1}
- {"followingId":1}
- {"followerId":1,"followingId":1} unique
- {"followingId":1,"createdAt":-1}
- {"followerId":1,"createdAt":-1}

## invitecodes (InviteCode)

|Path|Type|Reference|Required|
|---|---|---|---|
|code|String||yes|
|allowedEmail|String|||
|note|String|||
|maxUses|Number|||
|usedCount|Number|||
|isActive|Boolean|||
|expiresAt|Date|||
|createdBy|ObjectId|User||
|_id|ObjectId|||
|createdAt|Date|||
|updatedAt|Date|||
|__v|Number|||

Indexes

- {"code":1} unique
- {"isActive":1,"expiresAt":1}

## loginapprovals (LoginApproval)

|Path|Type|Reference|Required|
|---|---|---|---|
|userId|ObjectId|User|yes|
|tokenHash|String||yes|
|pollIdHash|String||yes|
|deviceHash|String||yes|
|deviceLabel|String|||
|ipAddress|String|||
|status|String|||
|expiresAt|Date||yes|
|_id|ObjectId|||
|createdAt|Date|||
|updatedAt|Date|||
|__v|Number|||

Indexes

- {"userId":1}
- {"tokenHash":1} unique
- {"pollIdHash":1} unique
- {"expiresAt":1} TTL 0s

## notifications (Notification)

|Path|Type|Reference|Required|
|---|---|---|---|
|recipient|ObjectId|User|yes|
|sender|ObjectId|User|yes|
|type|String||yes|
|post|ObjectId|Post||
|comment|ObjectId|Comment||
|isRead|Boolean|||
|_id|ObjectId|||
|createdAt|Date|||
|__v|Number|||

Indexes

- {"recipient":1}
- {"recipient":1,"createdAt":-1}
- {"recipient":1,"isRead":1,"createdAt":-1}

## posts (Post)

|Path|Type|Reference|Required|
|---|---|---|---|
|authorId|ObjectId|User|yes|
|requestId|String|||
|imageUrl|String||yes|
|imagePublicId|String||yes|
|tags|Array of String|||
|editedAt|Date|||
|revision|Number|||
|caption|String|||
|likes|Array of ObjectId|User||
|commentCount|Number|||
|removedAt|Date|||
|removedBy|ObjectId|User||
|removalReason|String|||
|restoreNote|String|||
|isRemoved|Boolean|||
|_id|ObjectId|||
|createdAt|Date|||
|__v|Number|||

Indexes

- {"authorId":1}
- {"tags":1,"_id":-1}
- {"authorId":1,"createdAt":-1,"_id":-1}
- {"createdAt":-1,"_id":-1}
- {"isRemoved":1,"createdAt":-1}
- {"authorId":1,"requestId":1} unique where {"requestId":{"$type":"string"}}

## preferences (Preference)

|Path|Type|Reference|Required|
|---|---|---|---|
|owner|ObjectId|User|yes|
|target|ObjectId|User|yes|
|kind|String||yes|
|_id|ObjectId|||
|__v|Number|||

Indexes

- {"owner":1,"target":1,"kind":1} unique
- {"target":1,"kind":1}

## reports (Report)

|Path|Type|Reference|Required|
|---|---|---|---|
|postId|ObjectId|Post|yes|
|reportedBy|ObjectId|User|yes|
|reason|String||yes|
|details|String|||
|status|String|||
|_id|ObjectId|||
|createdAt|Date|||
|updatedAt|Date|||
|__v|Number|||

Indexes

- {"postId":1}
- {"reportedBy":1}
- {"postId":1,"reportedBy":1} unique
- {"status":1,"createdAt":-1}

## savedposts (SavedPost)

|Path|Type|Reference|Required|
|---|---|---|---|
|user|ObjectId|User|yes|
|post|ObjectId|Post|yes|
|_id|ObjectId|||
|createdAt|Date|||
|__v|Number|||

Indexes

- {"user":1,"post":1} unique
- {"user":1,"_id":-1}

## users (User)

|Path|Type|Reference|Required|
|---|---|---|---|
|email|String||yes|
|passwordHash|String||yes|
|authProvider|String|||
|googleId|String|||
|suspension.until|Date|||
|suspension.reason|String|||
|suspension.by|ObjectId|User||
|role|String|||
|isDisabled|Boolean|||
|isEmailVerified|Boolean|||
|verificationMethod|String|||
|emailOtpHash|String|||
|emailOtpExpire|Date|||
|emailOtpAttempts|Number|||
|emailOtpLastSentAt|Date|||
|existingSignupWarningSentAt|Date|||
|trustedDevices|Array of DocumentArrayElement|||
|loginApprovalTimestamps|Array of Date|||
|profile.firstName|String|||
|profile.lastName|String|||
|profile.avatar|String|||
|profile.bio|String|||
|profile.phone|String|||
|resetPasswordToken|String|||
|resetPasswordExpire|Date|||
|_id|ObjectId|||
|createdAt|Date|||
|updatedAt|Date|||
|__v|Number|||

Indexes

- {"email":1} unique
- {"googleId":1}

## Relationships and lifecycle

```mermaid
erDiagram
  User ||--o{ Post : authors
  Post ||--o{ Comment : contains
  Comment o|--o{ Comment : parent
  User ||--o{ Comment : writes
  User ||--o{ SavedPost : saves
  Post ||--o{ SavedPost : target
  User ||--o{ Follow : either_end
  User ||--o{ Preference : either_end
  User ||--o{ Notification : receives_or_sends
  Post o|--o{ Notification : destination
  Comment o|--o{ Notification : destination
  Post ||--o{ Report : flagged
  User ||--o{ Announcement : publishes
  User ||--o{ LoginApproval : requests
```

Likes are embedded member IDs. A post revision changes only with caption edits. Stored counts are advisory, since visibility changes per request. A comment has at most one parent, and a missing parent hides its replies. Moderation hides posts without deleting saves. Hard deletion leaves unmatched references invisible through joins. Blocks sever follows, while a mute changes recommendations and alert delivery only. Eligibility uses campus settings or the existing environment fallback, with separate expiring invites. See [identity lifecycle](../AUTH.md).

## deletedmembers (DeletedMember)

Only the former ObjectId is retained as the unique _id. Deleting a profile writes this marker before removing the account, keeping references out of member queries even after the corresponding User no longer exists. This covers deletions through the application after installation. Historic orphan records need a separate inventory.
