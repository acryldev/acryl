# Plan: Control Center "Update the box" on WebBoxes.ai

Status: proposal, 2026-12-15. Plan only; no code yet. Branch `plan/cc-update-box`.

## The need

A box made from an app's GitHub repository is a copy: pushing new commits to the repository does not reach the box, not even when the
box is restarted. WebBoxes.ai now lets the person update it on the box page with **Update from GitHub**, and an agent can do the same with
the MCP tool `box_update_from_github`. ACRYL Control Center already has **Deploy to WebBoxes.ai** for an app on GitHub; a follow-up is
needed so the person knows where to update the box after later pushes.

## What WebBoxes.ai offers today

- **Box page** (`app/apps/web/src/components/webboxes/webbox-workspace.tsx`): **Update from GitHub** appears when the box is running, the
  person may deploy it (box level 3, edit and deploy), and the box was made from a GitHub repository (`source_repo` is set). It calls
  `updateBoxFromGitHub` (`app/apps/web/src/lib/server/box-service.server.ts`).
- **Service** (`updateBoxFromGitHub`, `updateFromGit`): takes in what was pushed since; fast-forwards when the box's history allows,
  otherwise merges. It returns one of:
  - `up_to_date`;
  - `updated` with `how` (fast-forward or merge), `from`, `to`, `files`, and `installNeeded` (the package files changed, so run
    `npm install` in the box);
  - `refused` with `reason` and `message`: unsaved (uncommitted) changes in the box, repository unreachable or no longer public, a merge
    conflict (the merge is undone and the files are named), or `no_repo` (the box was not made from a GitHub repository). Refusal is a
    normal answer, not an error.
- **MCP tool** `box_update_from_github` (`app/apps/web/src/lib/server/mcp/box-tools.server.ts`): input `{ box_id }`; needs a write
  access token, box level 3, and the box running. It returns the same statuses as the service.
- **Source recorded at creation**: `box-service.server.ts` stores `source_repo` from the New WebBox form's `github` value, with a
  trailing `.git` removed. A box made from a store Blend or the Blank app has no `source_repo` and cannot be updated from GitHub.
- **Not exposed to the CLI/Control Center yet**:
  - there is no dedicated HTTP route for the update with a bearer token; the update is a TanStack server function for the box page
    (`updateWebBoxFromGitHubFunction`, cookie session) and the MCP tool;
  - `boxes_list` and `box_get` select `BOX_COLUMNS`, which does not include `source_repo`, and no WebBoxes endpoint filters boxes by
    repository. The documented box fields are id, organization, project, name, title, state, data layer, group and page URL.
  - the box page is `https://webboxes.ai/dashboard/webboxes/<box name>`; the box list is `https://webboxes.ai/dashboard/webboxes`.

## What Control Center knows today

- `AppView.github` is the app's GitHub remote (`https://github.com/<owner>/<repo>`, from `githubOf` in
  `plugins/launcher/apps-registry.js`), and `app.name` is the folder name.
- `plugins/launcher-desktop/src/webboxes.ts` owns the WebBoxes.ai links: `WEBBOXES_NEW_BOX` (`/dashboard/webboxes`),
  `webboxesDeployUrl(github, name)` (New WebBox form prefilled with `github` and `name`) and `webboxesDeployBlendUrl` for store Blends.
  The selected app's panel and the Share panel's step 3 both open `webboxesDeployUrl` in the system browser.
- Control Center never learns what happens in that browser tab. It has no WebBoxes account, session, or access token; it makes no
  WebBoxes API calls; and it does not record a box id, box name or even whether the person pressed Create. A person may also change the
  prefilled box name, create the box in a different project or account, or create several boxes from the same repository.

## It cannot know which box belongs to an app (and should not guess)

- There is no stored link from an app to a box, and the deploy flow is external: no callback, no box id in the URL.
- Matching by repository alone is not unique: several boxes can be made from one repository (different projects, accounts or names), a
  box can be deleted or renamed, and a deploy may have been abandoned. The `github` in the app is only a remote URL, not proof that any
  box exists.
- WebBoxes does not currently return `source_repo` in `boxes_list`/`box_get` or offer a lookup by repository, so Control Center cannot
  ask "which of my boxes came from this repository?".
- Guessing the box page from the app name (`/dashboard/webboxes/<boxName(app.name)>`) is dishonest: the person may have renamed the
  box, used another name, or never created it, and the link would 404 or open the wrong box.
- Therefore v1 must not claim to know the box. It should hand the person to WebBoxes.ai, where the box list and the **Update from
  GitHub** button already show the right action.

## Simplest honest v1: a link to WebBoxes.ai

1. **`plugins/launcher-desktop/src/webboxes.ts`**: add one shared helper and constant for the boxes page, for example
   `WEBBOXES_BOXES = 'https://webboxes.ai/dashboard/webboxes'` and `webboxesBoxesUrl()` (the same page as `WEBBOXES_NEW_BOX` without
   the prefilled form parameters). Re-export it through `contract.ts` and `node.ts` if the terminal Control Center needs it later; the
   window imports it directly, as it does the other two links. No new URL shape is invented.
   - A guessed box-page URL is explicitly out of v1. If WebBoxes later accepts a repository filter on the boxes page
     (`/dashboard/webboxes?source_repo=<url>` or similar), the helper can pass it; today it has none.
2. **`plugins/launcher-desktop/src/client/Screen.tsx`, Share panel step 3 ("Deploy to WebBoxes.ai")**: add a second action next to
   **Deploy to WebBoxes.ai**: **Open WebBoxes.ai to update the box**. It is enabled when `app.github` is set (same condition as
   Deploy); without a GitHub remote it stays disabled with the same share-first note. On click it opens
   `openExternal(webboxesBoxesUrl())`.
   - Note beside it: "A box made from this repository does not update when you push. On webboxes.ai, open the box and press Update from
     GitHub. The box must be running and you need edit-and-deploy access; uncommitted changes or a conflicting merge are refused with
     the reason."
   - The direct **Deploy to WebBoxes.ai** button in the selected app's panel stays as it is; the update link lives in the Share panel's
     Deploy step, where there is room for the sentence and where Deploy already lives.
   - No store-Blend deploy action changes: a box made from a store Blend is not updated from GitHub.
3. **Tests**: Share panel test with a GitHub remote: clicking the new action opens exactly
   `https://webboxes.ai/dashboard/webboxes`; without a remote the action is disabled and the share-first note shows; `webboxes.spec.ts`
   checks the URL helper; the existing Deploy URL assertions stay unchanged. No network, no token, no new contract field.

This is a link, not an update: it cannot know which box, cannot show whether an update is available, and leaves Create/Update to
WebBoxes.ai. It is useful immediately, works offline locally, and does not break when a person has no box, several boxes, or used
another WebBoxes account.

## Later, if the box should be updated inside Control Center (v2)

The pieces below are needed before a button could call `box_update_from_github` itself; none belongs in v1.

1. **Know the box.**
   - WebBoxes exposes `source_repo` (and id, name, state, URL) on `boxes_list`/`box_get`, or a read endpoint that lists boxes for a
     repository, and ideally an unambiguous box id returned to the page when a deploy finishes (or the boxes page can be opened with
     the repository filter filled in).
   - Control Center matches the app's `github` to boxes after normalizing `.git` and trailing `/`; if there are 0 boxes it keeps the v1
     link, and if there are several it shows a chooser naming each box, its project and state. It never silently picks one.
2. **Authenticate.** The update tool needs a WebBoxes access token with write access and reach to the box's organization/project, and
   box level 3. Control Center has no WebBoxes sign-in today: add an opt-in Settings place for a token (or a WebBoxes device sign-in),
   kept in the person's secure storage, never logged or printed, with a way to disconnect it. Without a token, keep the v1 link.
3. **Call WebBoxes.** A documented bearer-token HTTP route for the update (`POST /api/webboxes/<id>/update-from-github`) or a stable
   MCP call over HTTPS returning the same statuses as `updateBoxFromGitHub`: `up_to_date`, `updated { how, from, to, files,
   installNeeded }`, `refused { reason, message }`. The box must be running and not moving. Today only the box page's server function
   and the MCP tool exist.
4. **Show the answer.** A button in the same Deploy step (and, once identity is known, on the app's panel) would show: up to date;
   updated with the commit range, changed files and, when `installNeeded`, a clear step to run `npm install` in the box (WebBoxes
   does not install packages for the update); or the refusal sentence from WebBoxes (unsaved changes, unreachable/private repository,
   conflict with the files named, not made from a repository). If the box is stopped, offer its WebBoxes page or start it there.
   Updating stays an explicit action, never automatic on push, and WebBoxes keeps the audit entry.
5. **Open question for the WebBoxes side**: expose `source_repo` in the read tools and add the update HTTP route (or say the MCP
   endpoint is the supported client API); then v2 can be built without storing a box id in every app.

## Recommendation

Ship v1 now: the shared boxes-page link in `webboxes.ts`, the **Open WebBoxes.ai to update the box** action and note in Share panel
step 3, and the two screen tests. Defer the in-app update until WebBoxes gives Control Center a way to identify the box by repository
and a bearer-token update call.
