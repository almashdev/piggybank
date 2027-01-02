# A restore never leaves files out without a word (REQ-077)

- `pb backup restore-files` looked in the bucket for the older readable copy and for the encrypted one. When the bucket did not answer at that moment, this read as "no files there", so a restore could finish with files missing. It now stops, puts nothing back and says that the bucket could not be read.
- The nightly second copy skipped an app's files for the same reason and still reported success. It now reports a failed second copy.
- The server test wrote files past its own test bucket, which remembers a folder for one second. It waits for that now. A new step stops the bucket and checks that the restore refuses.

No migration. No screen changed.
