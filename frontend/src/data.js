import { exceedsDocumentLimit } from './resume-payload.js';
import { readExperiences, readHeading, readProfile } from './resume-text.js';

/** @import { Resume, ResumeItem, ResumeSection, ResumeListItem } from './types' */

/** 编辑控件和导入校验共用数字范围，与后端 ResumeDocumentDTO 保持一致。 */
export const STYLE_LIMITS = {
  size: { name: '正文字号', min: 12, max: 19, step: 1 },
  line: { name: '行高', min: 1.2, max: 2.3, step: 0.1 },
  gap: { name: '模块间距', min: 10, max: 42, step: 1 },
  margin: { name: '左右边距', min: 24, max: 70, step: 1 },
};
export const MAX_SECTIONS = 200;
export const MAX_ITEMS = 200;
export const uid = () => crypto.randomUUID();
export const BASIC_FIELDS = {
  name: '姓名',
  role: '求职意向',
  phone: '手机号码',
  email: '电子邮箱',
  city: '所在城市',
  experience: '工作年限',
  age: '年龄',
  website: '个人主页',
  school: '最高学历',
  salary: '期望薪资',
  status: '求职状态',
  wechat: '微信号',
};

// 每个模块依次定义模块名、标题字段名和角色字段名。纯文本模块只需要模块名。
export const SECTION_TYPES = {
  education: ['教育背景', '学校名称', '专业 / 学历'],
  work: ['工作经历', '公司名称', '职位'],
  project: ['项目经历', '项目名称', '担任角色'],
  skills: ['专业技能'],
  summary: ['自我评价'],
  intern: ['实习经历', '公司名称', '职位'],
  awards: ['荣誉奖项'],
  cert: ['资格证书'],
  campus: ['校园经历', '组织名称', '职务'],
  custom: ['自定义模块'],
};
export const THEMES = { wave: '青岚商务', line: '极简线条', block: '经典色块', center: '雅致居中' };
export const FONTS = ['默认黑体', '宋体', '楷体', '微软雅黑'];
export const DEFAULT_STYLE = {
  theme: 'wave',
  color: '#106454',
  font: 0,
  size: 15,
  gap: 26,
  line: 1.8,
  margin: 44,
};

/**
 * @param {string} [title] 公司、学校或项目名称。
 * @param {string} [role] 职务、专业或项目角色。
 * @param {string} [period] 起止时间。
 * @param {string} [text] 详细描述，按换行符分段。
 * @returns {ResumeItem} 具有独立标识的新条目。
 */
export const entry = (title = '', role = '', period = '', text = '') => ({
  id: uid(),
  title,
  role,
  period,
  text,
});

/**
 * @param {string} type 模块类型。
 * @param {ResumeItem[]} [items] 条目列表，默认提供一个空白条目。
 * @param {string} [name] 自定义模块名称。
 * @returns {ResumeSection} 新建的可见模块。
 */
export const section = (type, items = [entry()], name = SECTION_TYPES[type][0]) => ({
  id: uid(),
  type,
  name,
  items,
  hidden: false,
});
const sampleBasic = {
  name: '林知夏',
  role: '产品经理',
  phone: '138 0013 8000',
  email: 'linzx@example.com',
  city: '上海',
  experience: '5年',
  photo: '/sample.png',
};

/** 每次打开示例均重新创建条目，避免多份简历共享标识和编辑状态。 */
function createSampleSections() {
  return [
    section('education', [
      entry(
        '浙江大学',
        '信息管理与信息系统 · 本科',
        '2016.09 - 2020.06',
        '主修课程：管理学、数据结构、数据库原理、用户研究与交互设计等。',
      ),
    ]),
    section('work', [
      entry(
        '上海云帆科技有限公司',
        '高级产品经理',
        '2023.03 - 至今',
        '负责企业协作平台的产品规划与迭代，主导需求调研、原型设计及上线验收。\n搭建用户行为分析体系，通过转化漏斗定位关键流失节点，新用户激活率提升 28%。\n协同设计、研发与运营团队完成 12 个版本交付，核心功能使用率提升 35%。',
      ),
      entry(
        '杭州星途网络科技有限公司',
        '产品经理',
        '2020.07 - 2023.02',
        '负责移动端用户增长与会员体系建设，推动注册、留存及付费路径优化。\n基于用户访谈与 A/B 测试重构新手引导流程，次日留存率提升 16%。',
      ),
    ]),
    section('project', [
      entry(
        '智能数据分析平台',
        '产品负责人',
        '2024.03 - 2024.10',
        '从 0 到 1 搭建自助分析平台，支持多维度数据查询、可视化报表与自动订阅。\n访谈 6 个业务部门，梳理 30 余项核心指标，将日常取数时间从 2 小时缩短至 15 分钟。',
      ),
    ]),
    section('skills', [
      entry(
        '',
        '',
        '',
        '熟练使用 Figma、Axure、XMind 等工具，能独立完成高保真原型及需求文档。\n熟悉 SQL 与 Tableau，具备用户行为分析、指标体系搭建及实验设计经验。',
      ),
    ]),
    section('summary', [
      entry(
        '',
        '',
        '',
        '关注真实的用户需求，善于把复杂问题拆解成可验证的产品方案。有跨团队协作和推动项目落地的经验。',
      ),
    ]),
  ];
}

/**
 * @param {boolean} [sample] 是否填入示例内容。
 * @returns {Resume} 新简历，每次创建都分配独立的模块、条目和样式。
 */
export function create(sample = false) {
  const basic = sample
    ? { ...sampleBasic }
    : { name: '', role: '', phone: '', email: '', city: '', experience: '', photo: '' };
  const sections = sample
    ? createSampleSections()
    : ['education', 'work', 'project', 'skills', 'summary'].map((type) => section(type));
  return {
    id: uid(),
    title: sample ? '产品经理简历' : '未命名简历',
    note: '',
    basic,
    sections,
    style: { ...DEFAULT_STYLE },
    updated: Date.now(),
  };
}

/**
 * 重排时保留原数组，避免污染撤销历史。
 * @template T
 * @param {T[]} items 原始顺序。
 * @param {number} from 要移动的下标。
 * @param {number} to 移动后的下标。
 * @returns {T[]} 新的排列顺序。
 */
export function reorder(items, from, to) {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) {
    return items;
  }
  const copy = items.slice();
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}

/**
 * 仅在指定列表内搜索，先筛选再排序，避免改变共享快照中的简历顺序。
 * @param {ResumeListItem[]} docs 当前账号的简历摘要和本地草稿。
 * @param {boolean} trash 是否仅查找回收站。
 * @param {string} query 不区分大小写的关键字。
 * @returns {ResumeListItem[]} 按最近编辑时间降序排列的匹配项。
 */
export function filterResumes(docs, trash, query) {
  const keyword = query.trim().toLowerCase();
  return docs
    .filter(({ title, basic, note, trash: removed }) => {
      if (Boolean(removed) !== trash) {
        return false;
      }
      return [title, basic.name, basic.phone, basic.email, note]
        .join(' ')
        .toLowerCase()
        .includes(keyword);
    })
    .sort((first, second) => second.updated - first.updated);
}

function invalidBackup() {
  throw new Error('备份格式不正确，请选择简页导出的 JSON 文件');
}
function readString(value, max = 60000) {
  if (typeof value !== 'string' || value.length > max) {
    invalidBackup();
  }
  return value;
}

function restoreSection(source) {
  if (
    !source ||
    typeof source.type !== 'string' ||
    !Object.hasOwn(SECTION_TYPES, source.type) ||
    !Array.isArray(source.items) ||
    source.items.length > MAX_ITEMS
  ) {
    invalidBackup();
  }
  const items = source.items.map((item) => {
    if (!item) {
      invalidBackup();
    }
    return entry(
      readString(item.title, 100),
      readString(item.role, 100),
      readString(item.period, 100),
      readString(item.text),
    );
  });
  return {
    ...section(source.type, items, readString(source.name, 40)),
    hidden: Boolean(source.hidden),
  };
}

/**
 * 从白名单字段恢复为新简历，重建所有标识，防止覆盖现有简历或加载第三方照片。
 * @param {string} raw 简页导出的 JSON 字符串。
 * @returns {Resume} 已完成结构和排版范围校验的简历。
 * @throws {Error} 备份损坏或存在不支持的字段值。
 */
export function parseBackup(raw) {
  let backup;
  try {
    backup = JSON.parse(raw);
  } catch {
    invalidBackup();
  }
  const { basic, sections, style, title, note } = backup ?? {};
  if (
    !Array.isArray(sections) ||
    sections.length > MAX_SECTIONS ||
    !basic ||
    typeof basic !== 'object' ||
    Array.isArray(basic)
  ) {
    invalidBackup();
  }
  if (
    !style ||
    typeof style.theme !== 'string' ||
    !Object.hasOwn(THEMES, style.theme) ||
    !/^#[a-f0-9]{6}$/i.test(readString(style.color, 7)) ||
    !Number.isInteger(style.font) ||
    !FONTS[style.font]
  ) {
    invalidBackup();
  }

  const doc = create();
  for (const [key, { min, max, step }] of Object.entries(STYLE_LIMITS)) {
    const value = style[key];
    if (
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      (step === 1 && !Number.isInteger(value))
    ) {
      invalidBackup();
    }
    doc.style[key] = value;
  }
  for (const key of ['font', 'theme', 'color']) {
    doc.style[key] = style[key];
  }
  doc.title = readString(title, 100);
  if (!doc.title.trim()) {
    invalidBackup();
  }
  doc.note = readString(note);
  for (const key of Object.keys(BASIC_FIELDS)) {
    if (Object.hasOwn(basic, key)) {
      doc.basic[key] = readString(basic[key], 100);
    }
  }
  const photo = readString(basic.photo, 1000000);
  if (photo && photo !== '/sample.png' && !/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(photo)) {
    invalidBackup();
  }
  doc.basic.photo = photo;
  doc.sections = sections.map(restoreSection);
  if (exceedsDocumentLimit(doc)) {
    throw new Error('简历内容超过 2 MB，请精简文字或压缩照片后再导入');
  }
  return doc;
}

/**
 * 将不同格式提取的行转为可编辑模块。个人资料只提取一次，未匹配的内容留在原处。
 * @param {string} text 文件中提取的纯文本，制表符表示列边界。
 * @param {string} title 去掉扩展名后的文件名。
 * @returns {Resume} 已分段的新简历。
 * @throws {Error} 无可读文字或超出简历字段容量。
 */
export function parseText(text, title) {
  if (text.length > 60000) {
    throw new Error('简历文字超过 6 万字，请精简后导入');
  }
  const doc = create();
  doc.title = title.trim().slice(0, 100) || doc.title;
  doc.sections = [];
  let type = 'basic';
  let lines = [];

  function appendSection() {
    if (!lines.length) {
      return;
    }
    let content = lines;
    if (type === 'basic') {
      const profile = readProfile(lines, doc.basic);
      doc.basic = profile.basic;
      content = profile.remaining;
    }
    lines = [];
    if (!content.length) {
      return;
    }
    const structured = SECTION_TYPES[type]?.length > 1;
    const items = structured
      ? readExperiences(content).map((item) => entry(item.title, item.role, item.period, item.text))
      : [entry('', '', '', content.join('\n'))];
    if (items.length > MAX_ITEMS) {
      throw new Error('单个模块超过 200 条经历，请精简后导入');
    }
    if (doc.sections.length >= MAX_SECTIONS) {
      throw new Error('简历模块超过 200 个，请精简后导入');
    }
    if (type === 'basic') {
      doc.sections.push(section('custom', items, '个人信息'));
    } else {
      doc.sections.push(section(type, items));
    }
  }

  for (const raw of text.split(/\r\n?|\n|\f/)) {
    const line = raw
      .replace(/[\u200b\ufeff]/g, '')
      .replace(/[\u00a0\u3000]/g, ' ')
      .trim();
    if (!line) {
      continue;
    }
    const heading = readHeading(line);
    if (!heading) {
      lines.push(line);
      continue;
    }
    if (type !== heading.type) {
      appendSection();
      type = heading.type;
    }
    if (heading.rest) {
      lines.push(heading.rest);
    }
  }
  appendSection();
  if (!doc.sections.length && !Object.values(doc.basic).some(Boolean)) {
    throw new Error('未提取到文字，扫描件请先转成文字版');
  }
  return doc;
}
