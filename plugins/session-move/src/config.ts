/**
 * WebBoxes server, model and size defaults shared by the CLI and the ACRYL app. Kept here so neither layer restates the protocol constants.
 */

export const DEFAULT_BASE = 'https://webboxes.ai'
export const TOKEN_URL = 'webboxes.ai, your account Settings, Access tokens'
/** The model a moved session continues with in the box (the durable engine's own default). */
export const DEFAULT_BOX_MODEL = 'deepseek/deepseek-flash'
/** The model DSH names on the turns the box ran, when they come back. */
export const DEFAULT_BACK_MODEL = 'deepseek-official/deepseek-v4-flash'
/** The largest session snapshot the box accepts (50 MB). */
export const MAX_SESSION_BYTES = 50 * 1024 * 1024
