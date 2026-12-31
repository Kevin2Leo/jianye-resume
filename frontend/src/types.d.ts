/** 编辑器、导入模块和保存接口共用的简历结构。 */
export interface ResumeItem {
  id: string;
  title: string;
  role: string;
  period: string;
  text: string;
}

export interface ResumeSection {
  id: string;
  type: string;
  name: string;
  items: ResumeItem[];
  hidden: boolean;
}

export interface ResumeStyle {
  theme: string;
  color: string;
  font: number;
  size: number;
  gap: number;
  line: number;
  margin: number;
}

export interface Resume {
  id: string;
  title: string;
  note: string;
  basic: Record<string, string>;
  sections: ResumeSection[];
  style: ResumeStyle;

  /** 客户端编辑时间只用于展示和排序，服务端版本号用于并发校验。 */
  updated: number;
  trash?: boolean;
}

/** 账号资料与简历基本信息分开维护，未设置的可选字段在前端统一为空字符串。 */
export interface AccountProfile {
  email: string;
  nickname: string;
  avatar: string;
}

/** 登录时间为 Unix 毫秒时间戳，设备名称由服务端归纳。 */
export interface LoginRecord {
  loginTime: number;
  ip: string;
  /** 登录 IP 对应的省市，或本机、内网、未知等提示。 */
  ipLocation: string;
  device: string;
}

/** 设备标识仅用于管理本人会话，不能作为登录凭据。 */
export interface LoginDevice extends LoginRecord {
  deviceId: string;
  lastActiveTime: number;
  current: boolean;
}

/** 仅在两次成功登录的城市明确不同时，登录接口才返回提醒。 */
export interface LoginCityAlert {
  accountId: string;
  currentLocation: string;
  currentLoginTime: number;
  previousLocation: string;
  previousLoginTime: number;
}

export interface Session {
  user: { id: string; phone: string } | null;
  csrfToken: string;
  legacyCount: number;
  passwordMinLength: number;
  localSmsEnabled: boolean;
  /** 仅当前登录页使用，刷新会话不会带回此字段。 */
  loginAlert?: LoginCityAlert;
}

/** 待保存的正文与服务器版本号分开存储，避免导入备份时复用旧版本。 */
export interface LibraryState {
  docs: Resume[];
  pending: string[];
  revisions: Record<string, number>;
  current?: string;
  library?: boolean;
  conflict?: boolean;
}

export type LibraryStore = ReturnType<typeof import('./resumes').createLibrary>;
export type Notify = (message: string) => void;
/** 备注和回收站状态由简历列表维护，不参与编辑器的撤销与重做。 */
export type ResumePatch = Partial<Pick<Resume, 'title' | 'basic' | 'sections' | 'style'>>;
export type EditResume = (changes: ResumePatch) => void;
export type SelectSection = (id: string | null) => void;
export type ChooseResume = (resume: Resume, add?: boolean) => void;
/** 操作成功后仅在当前登录页显示提示，换号时可预填新手机号。 */
export interface SessionResult {
  message: string;
  phone?: string;
}
export type EndSession = (reason?: string, result?: SessionResult) => void;
export interface WorkspaceProps {
  session: Session;
  store: LibraryStore;
  endSession: EndSession;
}

/** 列表不包含排版、经历和照片。摘要不能作为可编辑正文提交。 */
export type ResumeListItem = Pick<Resume, 'id' | 'title' | 'note' | 'basic' | 'updated' | 'trash'>;
export interface ResumeIndex {
  id: string;
  revision: number;
}
export interface ResumeSummary extends ResumeIndex {
  title: string;
  note: string;
  name: string;
  phone: string;
  email: string;
  updated: number;
  trash: boolean;
}

/** 旧服务仅返回版本索引时仍能读取正文。 */
export interface ResumeApi {
  list: () => Promise<Array<ResumeIndex | ResumeSummary>>;
  read: (id: string) => Promise<{ document: Resume; revision: number }>;
  save: (document: Resume, baseRevision: number) => Promise<{ revision: number }>;
}
