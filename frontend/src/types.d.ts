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

export interface Session {
  user: { id: string; phone: string } | null;
  csrfToken: string;
  legacyCount: number;
  passwordMinLength: number;
  localSmsEnabled: boolean;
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
export type EditResume = (changes: Partial<Resume>) => void;
export type SelectSection = (id: string | null) => void;
export type ChooseResume = (resume: Resume, add?: boolean) => void;
/** 换号成功时仅将新号码传给当前登录页面，不持久化。 */
export type EndSession = (reason?: string, changedPhone?: string) => void;
export interface WorkspaceProps {
  session: Session;
  store: LibraryStore;
  endSession: EndSession;
}

/** 同步时先比对版本索引，只向服务器请求发生变化的简历正文。 */
export interface ResumeApi {
  list: () => Promise<Array<{ id: string; revision: number }>>;
  read: (id: string) => Promise<{ document: Resume; revision: number }>;
  save: (document: Resume, baseRevision: number) => Promise<{ revision: number }>;
}
