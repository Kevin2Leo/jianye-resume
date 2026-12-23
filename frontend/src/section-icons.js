import {
  GraduationCap,
  BriefcaseBusiness,
  FolderOpen,
  Layers,
  UserRound,
  Medal,
  Award,
  School,
  FileText,
} from 'lucide-react';

// 编辑器和打印预览使用同一套模块图标。
export const SECTION_ICONS = {
  basic: UserRound,
  education: GraduationCap,
  work: BriefcaseBusiness,
  project: FolderOpen,
  skills: Layers,
  summary: UserRound,
  intern: BriefcaseBusiness,
  awards: Medal,
  cert: Award,
  campus: School,
  custom: FileText,
};
