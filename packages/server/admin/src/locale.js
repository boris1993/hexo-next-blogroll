'use strict';

export const languages = { en: 'English', 'zh-hans': '简体中文', 'zh-hant': '繁體中文' };

const translations = {
  theme: ['Theme', '主题', '主題'],
  light: ['Light', '浅色', '淺色'],
  dark: ['Dark', '深色', '深色'],
  language: ['Language', '语言', '語言'],
  admin: ['Administration', '管理后台', '管理後台'],
  login: ['Sign in', '登录', '登入'],
  loginDescription: ['Sign in to manage your blogroll.', '登录以管理友情链接。', '登入以管理友情連結。'],
  register: ['Create admin account', '创建管理员账号', '建立管理員帳號'],
  registerDescription: ['Choose a username and password for this blogroll.', '为友情链接管理后台设置用户名和密码。', '為友情連結管理後台設定使用者名稱和密碼。'],
  username: ['Username', '用户名', '使用者名稱'],
  password: ['Password', '密码', '密碼'],
  passwordHint: ['Use 6 to 128 characters, including spaces. A longer password is safer.', '请输入 6 至 128 个字符，可包含空格。较长的密码更安全。', '請輸入 6 至 128 個字元，可包含空格。較長的密碼更安全。'],
  or: ['or', '或', '或'],
  passkeyLogin: ['Sign in with a passkey', '使用通行密钥登录', '使用通行密鑰登入'],
  totpCode: ['Authenticator code', '身份验证器验证码', '驗證器驗證碼'],
  codeHint: ['Enter the current six-digit code from your authenticator app.', '请输入身份验证器中当前的六位验证码。', '請輸入驗證器中目前的六位驗證碼。'],
  useRecovery: ['Use a recovery code', '使用恢复码', '使用復原碼'],
  useAuthenticator: ['Use an authenticator code', '使用身份验证器验证码', '使用驗證器驗證碼'],
  recoveryCode: ['Recovery code', '恢复码', '復原碼'],
  sites: ['Manage links', '友情链接管理', '友情連結管理'],
  search: ['Search links', '搜索链接', '搜尋連結'],
  searchHint: ['Name, description or URL', '名称、描述或网址', '名稱、描述或網址'],
  status: ['Status', '状态', '狀態'],
  all: ['All live links', '全部未删除链接', '全部未刪除連結'],
  pending: ['Pending review', '待审核', '待審核'],
  approved: ['Approved', '已批准', '已核准'],
  deleted: ['Trash', '回收站', '資源回收筒'],
  site: ['Site', '网站', '網站'],
  favicon: ['Favicon', '网站图标', '網站圖示'],
  approval: ['Approval', '审核状态', '審核狀態'],
  deletedAt: ['Deleted on', '删除时间', '刪除時間'],
  actions: ['Actions', '操作', '操作'],
  approve: ['Approve', '批准', '核准'],
  delete: ['Delete', '删除', '刪除'],
  restore: ['Restore', '恢复', '還原'],
  selected: ['Selected: {count}', '已选 {count} 项', '已選 {count} 項'],
  selectPage: ['Select all links on this page', '选择本页全部链接', '選取本頁全部連結'],
  selectSite: ['Select {name}', '选择「{name}」', '選取「{name}」'],
  pageSize: ['Links per page', '每页链接数', '每頁連結數'],
  previous: ['Previous', '上一页', '上一頁'],
  next: ['Next', '下一页', '下一頁'],
  page: ['Page {page} of {pages}', '第 {page} 页，共 {pages} 页', '第 {page} 頁，共 {pages} 頁'],
  totalSites: ['Total links: {count}', '共 {count} 条链接', '共 {count} 筆連結'],
  approveCount: ['Approved {count} links.', '已批准 {count} 条链接', '已核准 {count} 筆連結'],
  deleteCount: ['Deleted {count} links.', '已删除 {count} 条链接', '已刪除 {count} 筆連結'],
  restoreCount: ['Restored {count} links.', '已恢复 {count} 条链接', '已還原 {count} 筆連結'],
  approveOne: ['Approved 1 link.', '已批准 1 条链接', '已核准 1 筆連結'],
  deleteOne: ['Deleted 1 link.', '已删除 1 条链接', '已刪除 1 筆連結'],
  restoreOne: ['Restored 1 link.', '已恢复 1 条链接', '已還原 1 筆連結'],
  approveNone: ['No links needed approval.', '没有需要批准的链接。', '沒有需要核准的連結。'],
  deleteNone: ['No links needed deletion.', '没有需要删除的链接。', '沒有需要刪除的連結。'],
  restoreNone: ['No links needed restoring.', '没有需要恢复的链接。', '沒有需要還原的連結。'],
  noSites: ['No links match these filters.', '没有符合条件的链接。', '沒有符合條件的連結。'],
  listFailed: ['Could not load the links. Please try again.', '无法加载链接，请重试。', '無法載入連結，請重試。'],
  SITE_DELETED: ['A selected link is in the trash. Refresh the list to see its current status.', '所选链接已在回收站中，请刷新列表查看其状态。', '選取的連結已在資源回收筒中，請重新整理清單查看其狀態。'],
  siteNotFound: ['A selected link is no longer available. Refresh the list to update your selection.', '所选链接已不存在，请刷新列表后重新选择。', '選取的連結已不存在，請重新整理清單後重新選取。'],
  refresh: ['Refresh list', '刷新列表', '重新整理清單'],
  account: ['Settings', '设置', '設定'],
  buildSecret: ['Build secret', '构建密钥', '建置密鑰'],
  buildSecretHint: ['Click Show, then Copy. Paste the secret into BLOGROLL_BUILD_SECRET in your Hexo build environment.', '点击「显示」和「复制」，将密钥粘贴到 Hexo 构建环境的 BLOGROLL_BUILD_SECRET 中。', '點選「顯示」和「複製」，將密鑰貼到 Hexo 建置環境的 BLOGROLL_BUILD_SECRET 中。'],
  show: ['Show', '显示', '顯示'],
  hide: ['Hide', '隐藏', '隱藏'],
  copy: ['Copy', '复制', '複製'],
  reset: ['Reset', '重置', '重設'],
  copied: ['Secret copied.', '已复制密钥。', '已複製密鑰。'],
  copyManually: ['Select the displayed secret and copy it manually.', '请选择显示的密钥并手动复制。', '請選取顯示的密鑰並手動複製。'],
  resetWarning: ['Resetting immediately disables the old secret. Copy the new one into your Hexo build environment before the next build.', '重置后旧密钥立即失效。请在下次构建前将新密钥复制到 Hexo 构建环境。', '重設後舊密鑰立即失效。請在下次建置前將新密鑰複製到 Hexo 建置環境。'],
  confirmReset: ['Confirm reset', '确认重置', '確認重設'],
  secretReset: ['New secret ready to copy.', '已生成新密钥，可以复制了。', '已產生新密鑰，可以複製了。'],
  logout: ['Sign out', '退出登录', '登出'],
  changePassword: ['Change password', '更改密码', '變更密碼'],
  currentPassword: ['Current password', '当前密码', '目前密碼'],
  newPassword: ['New password', '新密码', '新密碼'],
  passwordChanged: ['Password updated. Your other sessions have been signed out.', '密码已更新，其他会话已退出。', '密碼已更新，其他工作階段已登出。'],
  authenticator: ['Authenticator app', '身份验证器', '驗證器'],
  setup: ['Set up authenticator', '设置身份验证器', '設定驗證器'],
  setupHint: ['Add this setup key to your authenticator app, then enter its six-digit code.', '将此设置密钥添加到身份验证器，然后输入六位验证码。', '將此設定密鑰加入驗證器，然後輸入六位驗證碼。'],
  secret: ['Setup key', '设置密钥', '設定密鑰'],
  confirm: ['Verify and enable', '验证并启用', '驗證並啟用'],
  enabled: ['Enabled', '已启用', '已啟用'],
  disabled: ['Off', '未启用', '未啟用'],
  disable: ['Disable authenticator', '停用身份验证器', '停用驗證器'],
  cancel: ['Cancel', '取消', '取消'],
  recoveryHint: ['Save this code somewhere safe. Use it to sign in if you lose access to your authenticator.', '请妥善保存此恢复码。无法使用身份验证器时，可以用它登录。', '請妥善保存此復原碼。無法使用驗證器時，可以用它登入。'],
  rotated: ['Your recovery code has been replaced. Save the new code below.', '恢复码已更换，请保存下方的新恢复码。', '復原碼已更換，請儲存下方的新復原碼。'],
  viewCode: ['Show recovery code', '查看恢复码', '顯示復原碼'],
  replaceCode: ['Replace recovery code', '更换恢复码', '更換復原碼'],
  passkeys: ['Passkeys', '通行密钥', '通行密鑰'],
  noPasskeys: ['No passkeys registered.', '尚未注册通行密钥。', '尚未註冊通行密鑰。'],
  passkeyName: ['Passkey name', '通行密钥名称', '通行密鑰名稱'],
  addPasskey: ['Add passkey', '添加通行密钥', '新增通行密鑰'],
  remove: ['Remove', '移除', '移除'],
  loading: ['Loading…', '正在加载…', '載入中…'],
  deployment: ['Deployment', '部署', '部署'],
  deployNow: ['Deploy now', '立即部署', '立即部署'],
  confirmDeploy: ['Published links changed. Deploy now?', '已发布的链接已更改。立即部署？', '已發布的連結已變更。立即部署？'],
  deploySuccess: ['All webhooks accepted the deployment.', '所有 Webhook 均已接受部署请求。', '所有 Webhook 均已接受部署請求。'],
  deployFailed: ['Deployment needs attention', '部署未全部成功', '部署未全部成功'],
  retryAll: ['Retry all webhooks', '重试全部 Webhook', '重試所有 Webhook'],
  dismiss: ['Dismiss', '关闭', '關閉'],
  HTTP_ERROR: ['HTTP {status}', 'HTTP 状态码 {status}', 'HTTP 狀態碼 {status}'],
  TIMEOUT: ['Timed out. The remote outcome is unknown.', '请求超时，远端执行结果未知。', '請求逾時，遠端執行結果未知。'],
  NETWORK_ERROR: ['Network connection failed.', '网络连接失败。', '網路連線失敗。'],
  WEBHOOKS_DISABLED: ['Deployment webhooks are switched off.', '部署 Webhook 已关闭。', '部署 Webhook 已關閉。'],
  NO_WEBHOOKS: ['No deployment webhooks are configured.', '尚未配置部署 Webhook。', '尚未設定部署 Webhook。'],
  webhooks: ['Deployment webhooks', '部署 Webhook', '部署 Webhook'],
  webhookLoadFailed: ['Could not load webhook settings.', '无法加载 Webhook 设置。', '無法載入 Webhook 設定。'],
  webhooksEnabled: ['Enable deployment webhooks', '启用部署 Webhook', '啟用部署 Webhook'],
  noTargets: ['Add a webhook to enable deployment.', '请添加 Webhook 以启用部署。', '請新增 Webhook 以啟用部署。'],
  addWebhook: ['Add webhook', '添加 Webhook', '新增 Webhook'],
  editWebhook: ['Edit webhook', '编辑 Webhook', '編輯 Webhook'],
  webhookName: ['Webhook name', 'Webhook 名称', 'Webhook 名稱'],
  webhookUrl: ['Webhook HTTPS URL', 'Webhook HTTPS 地址', 'Webhook HTTPS 網址'],
  keepUrl: ['Leave blank to keep the current URL.', '留空以保留当前地址。', '留空以保留目前網址。'],
  edit: ['Edit', '编辑', '編輯'],
  save: ['Save changes', '保存更改', '儲存變更'],
  webhookSaved: ['Webhook saved.', 'Webhook 已保存。', 'Webhook 已儲存。'],
  webhookRemoved: ['Webhook removed.', 'Webhook 已移除。', 'Webhook 已移除。'],
  retry: ['Try again', '重试', '重試'],
  requestError: ['The request failed. Please try again.', '请求失败，请重试。', '請求失敗，請重試。'],
  INVALID_CREDENTIALS: ['The sign-in details are incorrect.', '登录信息有误。', '登入資訊有誤。'],
  INVALID_FIELD: ['Check the entered value and try again.', '请检查输入的内容后重试。', '請檢查輸入的內容後重試。'],
  INVALID_FLOW: ['Setup expired. Start again to get a new code.', '设置已过期，请重新开始。', '設定已過期，請重新開始。'],
  INVALID_TOTP: ['Enter a fresh code from your authenticator.', '请输入身份验证器中的最新验证码。', '請輸入驗證器中的最新驗證碼。'],
  PASSKEY_EXISTS: ['This passkey has already been registered.', '此通行密钥已注册。', '此通行密鑰已註冊。'],
  PASSKEY_UNAVAILABLE: ['Passkeys require a domain name. For local development, use localhost.', '通行密钥需要使用域名。本地开发时请使用 localhost。', '通行密鑰需要使用網域名稱。本機開發時請使用 localhost。'],
  passkeyError: ['The passkey operation could not be completed. Check your authenticator and try again.', '通行密钥操作未完成，请检查验证设备后重试。', '通行密鑰操作未完成，請檢查驗證裝置後重試。'],
  RATE_LIMITED: ['Too many attempts. Please try again later.', '尝试次数过多，请稍后重试。', '嘗試次數過多，請稍後重試。'],
  TOTP_ALREADY_ENABLED: ['An authenticator is already enabled. Reload the page.', '身份验证器已启用，请刷新页面。', '驗證器已啟用，請重新整理頁面。'],
  TOTP_DISABLED: ['Your authenticator is disabled. Reload the page.', '身份验证器已停用，请刷新页面。', '驗證器已停用，請重新整理頁面。'],
};

export function messages(language) {
  const index = Object.keys(languages).indexOf(language);
  return Object.fromEntries(Object.entries(translations).map(([key, values]) => [key, values[index]]));
}

export function detectLanguage(preferred) {
  for (const tag of preferred) {
    const [language, ...subtags] = tag.toLowerCase().split('-');
    if (language === 'en') return 'en';
    if (language !== 'zh') continue;
    if (subtags.includes('hans')) return 'zh-hans';
    if (subtags.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part))) return 'zh-hant';
    return 'zh-hans';
  }
  return 'en';
}

export function preference(key, value) {
  try {
    const name = 'blogroll-' + key;
    if (value === undefined) return localStorage.getItem(name);
    localStorage.setItem(name, value);
  } catch {
    // Browsers that block storage can still use the controls for this page.
  }
}

export function initialLanguage() {
  const saved = preference('language');
  return Object.hasOwn(languages, saved) ? saved : detectLanguage(navigator.languages || [navigator.language]);
}
