/** Dictionaries for the cloud actions, dialog and row action. */

import { LIVE_CHAT_MESSAGE } from '../shared.ts'

export type CloudLocaleKey =
  | 'headerAction'
  | 'rowAction'
  | 'inCloud'
  | 'dialogTitle'
  | 'liveMessage'
  | 'checking'
  | 'cannotMove'
  | 'ready'
  | 'unavailable'
  | 'close'

export const en: Record<CloudLocaleKey, string> = {
  headerAction: 'Continue in the cloud',
  rowAction: 'Continue in the cloud',
  inCloud: 'In the cloud',
  dialogTitle: 'Continue in the cloud',
  liveMessage: LIVE_CHAT_MESSAGE,
  checking: 'Checking the session...',
  cannotMove: 'This session cannot move yet:',
  ready: 'This session can move to a WebBoxes box.',
  unavailable: 'The cloud state is not available yet.',
  close: 'Close',
}

export const zh: Record<CloudLocaleKey, string> = {
  headerAction: '继续在云端',
  rowAction: '继续在云端',
  inCloud: '在云端',
  dialogTitle: '继续在云端',
  liveMessage: '这个聊天在这里打开着，所以还不能移动：运行中的聊天持有它的会话。关闭 ACRYL，再打开它时不要打开这个聊天，然后在左侧列表的这一行使用“继续在云端”。没有改动任何内容。',
  checking: '正在检查会话...',
  cannotMove: '这个会话还不能移动：',
  ready: '这个会话可以移动到 WebBoxes box。',
  unavailable: '云端状态暂时不可用。',
  close: '关闭',
}
