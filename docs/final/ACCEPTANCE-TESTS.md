# Acceptance evidence

Fixture preconditions are fresh temporary MongoDB, dummy verified members A and B, an administrator, and mocked external providers. Tests below refer to backend/tests/*.test.js and tests/newsprint.cjs. These are repeatable local demonstrations. Institutional sign-off and live providers remain separate.

|Criterion|Steps and expected result|Observed evidence|Local verdict|
|---|---|---|---|
|AC-01 FR-01|Attempt outside signup without admission. Access must be denied.|campus_admission and auth reject unauthorized registration. Existing PR 12 integration retained.|Pass locally. Identity teammate owns live policy and provider evidence|
|AC-02 FR-03|Select image and caption, share, refresh and find the stored post.|media verifies decoded WebP, delivery and one write on retry. Browser final recovered Open day and found it after refresh.|Pass with simulated storage|
|AC-03 FR-05|Like a visible post, refetch and unlike. Expect one persisted reaction then zero.|engagement and final check the response and subsequent viewer state including after editing. Browser all checks pressed state.|Pass|
|AC-04 FR-06|Comment then reply. Refetch and verify text, author, counts and one reply notification.|replies, engagement and final cover visibility and persistence. Browser final dropped a successful HTTP response, retried, verified one row and opened the reply from the bell.|Pass|
|AC-05 FR-07|Follow B, inspect both profiles and lists, unfollow and recheck.|e2e_walkthrough checks both counters. final checks persisted lists on both sides. Browser all uses Profile and Explore.|Pass|
|AC-06 FR-09|Report a post, remove as admin, verify member access is gone, restore while author disabled and recheck after enabling.|Browser all covers report queue and restoration. restore and safety cover feed and independent restrictions. final checks direct, saved, caption and tag visibility. media checks protected bytes.|Pass|

## Rehearsal notes

Refresh the member view after changes from the administrator session. Existing open pages do not receive moderation pushes. Try offline caption recovery with a synthetic image. Reselect the same file after refresh. Use the demo guide for the two-role presentation.
