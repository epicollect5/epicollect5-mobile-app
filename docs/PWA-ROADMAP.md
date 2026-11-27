# PWA Roadmap

Pending PWA work that depends on server-side support. Client-side code for
these items already exists but is not reachable in the app yet.

## File deletion (stored media)

**Status:** client code in place, server endpoints not built yet — the feature
is not reachable from the app, so no file can be deleted from the PWA today.

What exists on the client:

- The media popover (`PopoverQuestionMedia.vue`) renders a delete action and
  branches to `removePWA()` on the PWA.
- Cached (temp) files: `removePWA()` calls `webService.deleteTempMediaFile()`
  to delete the uploaded temp file from the server.
- Stored (saved) files: the filename is pushed to
  `rootStore.queueRemoteFilesToDeletePWA` and the answer is blanked; the
  deletion is meant to ride the next entry upload as `files_to_delete`
  (`json-transformer-service._makeJsonEntry`).

What is missing server-side: the temp-media delete endpoint used by
`deleteTempMediaFile()`, and the handling of `files_to_delete` on the upload
endpoint. Until then, `removePWA()` stays unreachable (the media action button
is not rendered on the PWA, see `QuestionLabelAction.vue`).

When the server side ships, fix the client queue lifecycle first:

- `queueRemoteFilesToDeletePWA` is never cleared: stale deletions would be
  re-sent on every subsequent upload for the whole session.
- Queue items carry only `{type, filename}` — no owning entry uuid — so
  deletions cannot be scoped and can outlive the edit that queued them
  (quit-without-save deletes a file the entry still references).
- The queue is attached to every uploaded entry, branch entries included,
  regardless of which entry owns the files.
- Its native counterpart (`queueFilesToDelete`) handles all three: it is
  reset at session start, scoped by `entryUuid`, and discarded on quit
  (`branch-entry-service.discardBranchDeleteQueue`).
