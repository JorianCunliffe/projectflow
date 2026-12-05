# Project correspondence

The project panel previews work from the matched HyperFlow thread. Applying the preview creates or links native tasks. The opening request, dated answer and resolving passage are available on the panel and in the task editor. Evidence changes and retractions are reconciled on the next sync. The organisation's Firebase transaction commits before HyperFlow receives its delivery receipt.

Deploy the reviewed membership and revision rules from `database.rules.json` to the intended Realtime Database. Existing membership comes from the stored Firebase UID-to-organisation association. Joining another existing organisation requires an invitation. Grants for correspondence are stored under `projectWorkConnections/<org>`, readable only by a signed-in, nonanonymous member of that organisation.

The scheduled GitHub Actions worker runs at minutes 7, 22, 37 and 52 UTC when repository variable `PROJECTFLOW_WORK_ENABLED` is `true`. Set the Actions secret `PROJECTFLOW_WORK_ACCOUNT` to a JSON object with `email`, `password`, `apiKey`, and `organisation` for a dedicated Firebase organisation member. Enable individual projects in their preview. A failed run leaves pending changes for retry. To stop scheduled delivery, set the variable to `false`.

Run `node --import tsx --test scripts/test-project-work.ts` for replay, human updates, original Firebase collection keys and concurrent edits. Use `node --import tsx scripts/test-membership.ts` against local Auth and Realtime Database emulators on ports 9901 and 9900. The browser test in HyperFlow exercises both apps and the worker.
