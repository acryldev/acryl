/**
 * WebBoxes.ai links the Control Center opens, in one place for every face: the window (this package's Screen) and the terminal (`acryl`, which imports
 * webboxesDeployUrl and webboxesDeployBlendUrl through `@acryldev/launcher-desktop/node`). Never build these URLs anywhere else.
 */

/** WebBoxes.ai's WebBoxes page: with `github` (a public https://github.com/owner/repo) and `name` it opens the New WebBox form filled in. */
export const WEBBOXES_NEW_BOX = 'https://webboxes.ai/dashboard/webboxes'

/** The box name WebBoxes accepts: lower case letters, digits and dashes, at most 40 characters. */
const boxName = (text: string): string => text.toLowerCase().replace(/[^a-z0-9-]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 40)

/** WebBoxes.ai's New WebBox form, opened with the app's repository filled in (the person signs in and presses Create there). */
export function webboxesDeployUrl(github: string, name: string): string {
  const url = new URL(WEBBOXES_NEW_BOX)
  url.searchParams.set('github', github)
  url.searchParams.set('name', boxName(name))
  return url.href
}

/**
 * WebBoxes.ai's New WebBox form for a store Blend: with `?blend=<id>` the form opens on that registry Blend (the person signs in and presses
 * Create there). A community Blend that lives on GitHub rather than in the registry (`source` is `github:owner/repo#tag`) deploys from its
 * repository, as a shared app does.
 */
export function webboxesDeployBlendUrl(blend: { readonly id: string; readonly source?: string | undefined }): string {
  const name = boxName(blend.id.split('.').pop() ?? blend.id)
  const repository = /^github:([A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+)(?:#.*)?$/u.exec(blend.source ?? '')
  if (repository?.[1] !== undefined) return webboxesDeployUrl(`https://github.com/${repository[1]}`, name)
  const url = new URL(WEBBOXES_NEW_BOX)
  url.searchParams.set('blend', blend.id)
  url.searchParams.set('name', name)
  return url.href
}

/**
 * WebBoxes.ai's boxes page filtered to the boxes made from an app's GitHub repository (`?repo=<owner>/<name>`), where each box shows
 * **Update from GitHub** when the box runs and the person may edit and deploy it. The link carries the repository; it never guesses a box.
 */
export function webboxesBoxesUrl(github: string): string {
  const url = new URL(WEBBOXES_NEW_BOX)
  const repository = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/u.exec(github.trim())
  if (repository?.[1] !== undefined && repository[2] !== undefined) url.searchParams.set('repo', `${repository[1]}/${repository[2]}`)
  return url.href
}
