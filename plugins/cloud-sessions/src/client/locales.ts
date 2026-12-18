/** Dictionaries for the cloud actions, dialog, dock and row action. */

import { LIVE_CHAT_MESSAGE } from '../shared.ts'

export type CloudLocaleKey =
  | 'headerAction'
  | 'rowAction'
  | 'inCloud'
  | 'openCloud'
  | 'headerTitle'
  | 'dialogTitle'
  | 'liveMessage'
  | 'checking'
  | 'cannotMove'
  | 'ready'
  | 'unavailable'
  | 'close'
  | 'tokenTitle'
  | 'tokenBody'
  | 'tokenLink'
  | 'tokenSave'
  | 'tokenHelper'
  | 'tokenLabel'
  | 'tokenConnected'
  | 'tokenReadOnly'
  | 'tokenReadOnlyHint'
  | 'tokenEnv'
  | 'replaceToken'
  | 'boxIntro'
  | 'chooseBox'
  | 'boxesEmpty'
  | 'newBoxRow'
  | 'notBlend'
  | 'fullTokenHint'
  | 'boxNameLabel'
  | 'boxNameRule'
  | 'organizationLabel'
  | 'creatingBox'
  | 'cancel'
  | 'continueAction'
  | 'preparing'
  | 'sendingSession'
  | 'sendingProject'
  | 'keySend'
  | 'nothingSent'
  | 'runningInCloud'
  | 'openOnWebBoxes'
  | 'followingRun'
  | 'watchStopped'
  | 'waitingEvents'
  | 'messageLabel'
  | 'sendMessage'
  | 'messageQueued'
  | 'messageDone'
  | 'messageUnanswered'
  | 'messageRefused'
  | 'messageNoAnswer'
  | 'messageUncertainHint'
  | 'sendAgain'
  | 'emptyMessage'
  | 'continueMidWork'
  | 'bringBack'
  | 'bringingBack'
  | 'turnRunningHint'
  | 'retryMerge'
  | 'savedCopy'
  | 'showSavedCopy'
  | 'hideSavedCopy'
  | 'tookBack'
  | 'workspaceNone'
  | 'workspaceSent'
  | 'newerCopy'
  | 'blockReason'
  | 'entryLabel'
  | 'keyHeadline'

export const en: Record<CloudLocaleKey, string> = {
  headerAction: 'Continue in the cloud',
  rowAction: 'Continue in the cloud',
  inCloud: 'In the cloud',
  openCloud: 'Open the cloud session',
  headerTitle: 'Move this chat to a WebBoxes box and keep working there',
  dialogTitle: 'Continue in the cloud',
  liveMessage: LIVE_CHAT_MESSAGE,
  checking: 'Checking the session...',
  cannotMove: 'This session cannot move yet:',
  ready: 'This session can move to a WebBoxes box.',
  unavailable: 'The cloud state is not available yet.',
  close: 'Close',
  tokenTitle: 'Connect WebBoxes',
  tokenBody:
    'No WebBoxes access token yet. Make one at webboxes.ai, Settings, Access tokens, then paste it here. Write access moves a session; full access can also create a box from this Blend.',
  tokenLink: 'Open WebBoxes access tokens',
  tokenSave: 'Save token',
  tokenHelper: 'Saved only on this computer, owner-only, and shared with acryl cloud.',
  tokenLabel: 'WebBoxes access token',
  tokenConnected: 'Connected as {name}. Token level: {level}.',
  tokenReadOnly: 'This access token only reads.',
  tokenReadOnlyHint:
    'This token can watch but cannot move the session. Make a token with write access, or full access to create a box from this Blend.',
  tokenEnv: 'The token comes from WEBBOXES_TOKEN.',
  replaceToken: 'Replace token',
  boxIntro: 'The session stops on this computer and continues in the box you pick.',
  chooseBox: 'Choose a box',
  boxesEmpty: 'No boxes yet.',
  newBoxRow: 'New box from {blend}',
  notBlend:
    'This project is not an ACRYL Blend. Pick an existing box, or create one on WebBoxes.ai.',
  fullTokenHint:
    'Creating a box needs a full access token. Write access can still move the session to an existing box.',
  boxNameLabel: 'Box name',
  boxNameRule:
    'Use 2 to 40 lowercase letters, digits or dashes. Start and end with a letter or digit.',
  organizationLabel: 'Organization',
  creatingBox: 'Creating box {name}... This can take about a minute.',
  cancel: 'Cancel',
  continueAction: 'Continue in the cloud',
  preparing: 'Stopping the session here and preparing the copy...',
  sendingSession: 'Sending the session file...',
  sendingProject: 'Sending the project folder...',
  keySend: 'Send without them',
  nothingSent: 'Nothing was sent. The session is open here again.',
  runningInCloud: 'Running in the cloud on {box}',
  openOnWebBoxes: 'Open on WebBoxes',
  followingRun: 'Following the run',
  watchStopped: 'Watch stopped.',
  waitingEvents: 'Waiting for events...',
  messageLabel: 'Message the box',
  sendMessage: 'Send',
  messageQueued: 'The box has the message ({status}).',
  messageDone: 'The box already ran this message. Bring the session home to continue here.',
  messageUnanswered: 'The box took the message but gave no answer to it{reason}.',
  messageRefused: 'The box refused it ({status}): {message}',
  messageNoAnswer: 'No answer from the server: {message}',
  messageUncertainHint: 'It may have arrived. Send the same message again; it cannot run twice.',
  sendAgain: 'Send again',
  emptyMessage: 'Write a message first.',
  continueMidWork:
    'The session stopped mid-work. Send the message below to continue it in the box.',
  bringBack: 'Bring it back',
  bringingBack: 'Bringing it back...',
  turnRunningHint: 'Follow the turn here, then press Bring it back when it finishes.',
  retryMerge: 'Try adding the turns again',
  savedCopy: "The box's copy is saved at {file}",
  showSavedCopy: "Show the box's copy",
  hideSavedCopy: "Hide the box's copy",
  tookBack:
    'Took "{chat}" back: {turns} new {turnWord} from the box added here ({appended} log lines).',
  workspaceNone:
    'No project folder was sent: the session has no folder that exists on this computer.',
  workspaceSent: 'Sent the project folder {project}: commit {commit} on {branch}.',
  newerCopy:
    'The box released a newer copy of this session that is not here yet: take it back first.',
  blockReason: 'This session is running in the cloud on {box}. Bring it back to continue here.',
  entryLabel: 'Cloud entries',
  keyHeadline:
    'Found {count} {thing} that {look} like keys. They are removed from the copy that is sent (your local session keeps them):',
}

export const zh: Record<CloudLocaleKey, string> = {
  headerAction: '继续在云端',
  rowAction: '继续在云端',
  inCloud: '在云端',
  openCloud: '打开云端会话',
  headerTitle: '把这个聊天移到 WebBoxes box 并在那里继续',
  dialogTitle: '继续在云端',
  liveMessage:
    '这个聊天在这里打开着，所以还不能移动：运行中的聊天持有它的会话。关闭 ACRYL，再打开它时不要打开这个聊天，然后在左侧列表的这一行使用“继续在云端”。没有改动任何内容。',
  checking: '正在检查会话...',
  cannotMove: '这个会话还不能移动：',
  ready: '这个会话可以移动到 WebBoxes box。',
  unavailable: '云端状态暂时不可用。',
  close: '关闭',
  tokenTitle: '连接 WebBoxes',
  tokenBody:
    '还没有 WebBoxes 访问令牌。请到 webboxes.ai 的设置、访问令牌中生成一个，然后粘贴到这里。写入权限可以移动会话；完全权限还可以用这个 Blend 创建 box。',
  tokenLink: '打开 WebBoxes 访问令牌',
  tokenSave: '保存令牌',
  tokenHelper: '只保存在这台电脑上，仅本人可读，并与 acryl cloud 共享。',
  tokenLabel: 'WebBoxes 访问令牌',
  tokenConnected: '已连接为 {name}。令牌级别：{level}。',
  tokenReadOnly: '这个访问令牌只能读取。',
  tokenReadOnlyHint:
    '这个令牌只能观看，不能移动会话。请生成有写入权限的令牌，或用完全权限创建这个 Blend 的 box。',
  tokenEnv: '令牌来自 WEBBOXES_TOKEN。',
  replaceToken: '替换令牌',
  boxIntro: '会话会在这台电脑上停止，并在你选择的 box 中继续。',
  chooseBox: '选择一个 box',
  boxesEmpty: '还没有 box。',
  newBoxRow: '用 {blend} 新建 box',
  notBlend: '这个项目不是 ACRYL Blend。请选择已有的 box，或在 WebBoxes.ai 上创建一个。',
  fullTokenHint: '创建 box 需要完全访问令牌。写入权限仍然可以把会话移到已有的 box。',
  boxNameLabel: 'box 名称',
  boxNameRule: '使用 2 到 40 个小写字母、数字或连字符。以字母或数字开头和结尾。',
  organizationLabel: '组织',
  creatingBox: '正在创建 box {name}... 这可能需要大约一分钟。',
  cancel: '取消',
  continueAction: '继续在云端',
  preparing: '正在这里停止会话并准备副本...',
  sendingSession: '正在发送会话文件...',
  sendingProject: '正在发送项目文件夹...',
  keySend: '不带它们发送',
  nothingSent: '没有发送任何内容。会话在这里重新打开了。',
  runningInCloud: '正在云端运行，box：{box}',
  openOnWebBoxes: '在 WebBoxes 打开',
  followingRun: '正在跟随运行',
  watchStopped: '观看已停止。',
  waitingEvents: '等待事件...',
  messageLabel: '给 box 发消息',
  sendMessage: '发送',
  messageQueued: 'box 已收到消息（{status}）。',
  messageDone: 'box 已经运行过这条消息。把会话带回来以便在这里继续。',
  messageUnanswered: 'box 接收了消息但没有回应{reason}。',
  messageRefused: 'box 拒绝了它（{status}）：{message}',
  messageNoAnswer: '服务器没有回应：{message}',
  messageUncertainHint: '它可能已经送达。请再次发送同一条消息；它不会运行两次。',
  sendAgain: '再次发送',
  emptyMessage: '请先写一条消息。',
  continueMidWork: '会话在工作途中停止了。发送下面的消息以在 box 中继续。',
  bringBack: '带回来',
  bringingBack: '正在带回来...',
  turnRunningHint: '在这里跟随这一轮，结束后再按“带回来”。',
  retryMerge: '再次尝试添加这些轮次',
  savedCopy: 'box 的副本保存在 {file}',
  showSavedCopy: '显示 box 的副本',
  hideSavedCopy: '隐藏 box 的副本',
  tookBack: '已将 “{chat}” 带回：从 box 添加了 {turns} 个新轮次（{appended} 行日志）。',
  workspaceNone: '没有发送项目文件夹：这个会话在这台电脑上没有存在的文件夹。',
  workspaceSent: '已发送项目文件夹 {project}：提交 {commit}，分支 {branch}。',
  newerCopy: 'box 已释放这个会话的更新副本，但这里还没有：请先把它带回来。',
  blockReason: '这个会话正在云端的 {box} 上运行。把它带回来才能在这里继续。',
  entryLabel: '云端记录',
  keyHeadline:
    '发现 {count} 个看起来像密钥的{thing}。它们已从发送的副本中移除（本地会话会保留它们）：',
}
