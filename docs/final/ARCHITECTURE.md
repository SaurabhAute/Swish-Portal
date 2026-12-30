# Request flow

```mermaid
flowchart LR
  R[React Router] --> G[ProtectedRoute or AdminRoute]
  G --> V[Newsprint pages and shared cards]
  V --> A[services/api.js]
  A --> E[Express]
  E --> J[JWT and active account check]
  J --> P[Visibility or admin role]
  P --> C[Controllers]
  C --> M[(MongoDB)]
  C --> I[Sharp]
  I --> S[Authenticated Cloudinary]
  S --> E
```

The token interceptor identifies a session. Protected controllers authorize each resource again. User summaries whitelist public fields. Request-local exclusions enforce current suspension, block and mute decisions. No access decision is cached across requests.

```mermaid
flowchart TD
  Upload --> Multer --> Decode --> WebP --> Storage --> Post
  Post --> Caption --> Tags
  Search --> Visibility --> Names
  Visibility --> Caption
  Visibility --> Tags
  Post --> Like
  Post --> Comment --> Reply
  Like --> Alert
  Comment --> Alert
  Reply --> Alert
  Follow --> Alert
  Alert --> DestinationCheck --> Read --> PostOrProfile
  Bookmark --> UniquePair --> JoinVisiblePost --> SavedTab
  Report --> Review --> HideOrRestore --> Visibility
```

## Data decisions

- The client submits media and text together. The server validates the byte stream, rotates and re-encodes it before upload. New post responses contain a protected route. MemberImage cancels requests and revokes object URLs on cleanup.
- Post actions are visible directly in the shared card toolbar. This avoids nesting the existing report, delete and keyboard controls behind a second menu. Copy link offers a selectable input when the clipboard is unavailable.
- Saving creates a unique user/post pair. One batch query hydrates saved state. Filtering precedes pagination. Admin removal does not grant a bookmark exception.
- Search waits 300 ms, cancels stale requests, and uses escaped literal names or captions. Hashtags use NFC lowercase, letters, digits, marks and underscores, at most 40 code points each and 15 distinct tags per post. Legacy captions render tags immediately. Indexed discovery requires backfill.
- Explore ranks the newest 40–80 eligible candidates by twice visible likes, three times visible discussion count and a freshness bonus declining from 24 to zero over 24 hours. Suggested members rank by visible follower count within a bounded set. Trending tags count posts among the newest 250 eligible IDs.
- Reply notifications target the parent author. Reads join posts, comments and parents before computing totals. A direct notification opens the target discussion and highlights the comment. Missing destinations show an unavailable state.
- Text drafts live in session storage under member and resource keys for at most a day on retrieval. Retried writes reuse submission IDs. A refreshed upload requires reselecting the original file. Existing identity and hosting modules remain teammate-owned.
