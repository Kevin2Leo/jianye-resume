/** @import { Resume } from './types' */

// 只有完整标题或冒号前的标题才参与匹配，避免把正文中的工作经历等词误判成模块。
const titles = {
  basic: '基本信息|个人信息|个人资料|基本资料|联系方式|个人简历|简历|人才简历|Resume|CV|Contact',
  education: '教育背景|教育经历|教育信息|学习经历|Education|Education Background',
  work: '工作经历|工作经验|工作履历|职业经历|任职经历|Work Experience|Employment History|Professional Experience',
  intern: '实习经历|实习经验|Internship|Internships|Internship Experience',
  project: '项目经历|项目经验|项目实践|项目介绍|Projects|Project Experience',
  skills:
    '专业技能|专业能力|职业技能|技能特长|技能清单|技术栈|个人技能|技能|Skills|Technical Skills',
  campus: '校园经历|校园实践|在校经历|社会实践|Campus Experience',
  awards: '荣誉奖项|获奖经历|获奖情况|所获荣誉|奖项荣誉|Awards|Honors',
  cert: '资格证书|技能证书|相关证书|职业资格|证书|Certifications|Certificates',
  summary: '自我评价|个人评价|自我介绍|个人简介|个人优势|自我总结|Summary|Profile|About Me',
  custom: '自定义模块',
};
const compact = (text) => text.replace(/\s/g, '').toLowerCase();
const headings = new Map();
for (const [type, names] of Object.entries(titles)) {
  for (const name of names.split('|')) {
    headings.set(compact(name), type);
  }
}

/**
 * @param {string} line 一个段落或一行中的独立标题。
 * @returns {{type:string, rest:string} | null} 模块类型和标题同行的正文。
 */
export function readHeading(line) {
  const separator = line.search(/[:：\t]/);
  const label = separator < 0 ? line : line.slice(0, separator);
  if (label.length > 64) {
    return null;
  }
  const name = compact(label)
    .replace(/^[◆■●▪★#•\-—]+/, '')
    .replace(/^(?:[（(]?[一二三四五六七八九十\d]+[）)、.．]|0\d)/, '')
    .replace(/^[【[\-—]+|[】\]\-—]+$/g, '');
  const type = headings.get(name);
  const rest = separator < 0 ? '' : line.slice(separator + 1).trim();
  if (!type || (name === '工作经验' && /^\d+\s*年/.test(rest))) {
    return null;
  }
  return { type, rest };
}

const fields = {
  name: '姓名|名字|Name',
  role: '求职意向|意向岗位|目标职位|应聘职位|期望职位|求职岗位|应聘岗位|目标岗位',
  phone: '手机号码|联系电话|联系方式|手机号|手机|电话|移动电话|Phone|Mobile|Tel',
  email: '电子邮箱|电子邮件|邮箱地址|邮箱|E-mail|Email',
  city: '所在城市|现居城市|现居住地|现居地|居住地|现居|城市|City',
  experience: '工作年限|工作经验|从业年限|工作时长',
  school: '最高学历|学历',
  salary: '期望薪资|期望薪酬',
  status: '求职状态|目前状态',
  website: '个人主页|个人网站|网站|Website',
  wechat: '微信号|微信|WeChat',
  age: '年龄',
};
const labels = new Map();
for (const [key, names] of Object.entries(fields)) {
  for (const name of names.split('|')) {
    labels.set(compact(name), key);
  }
}
const email = /(?<![\w.+-])[\w.+-]{1,100}@[\w.-]{1,100}\.[a-z]{2,}/i;
const phone = /(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/;
const fieldLabel = new RegExp(`(?:${[...labels.keys()].join('|')}) *[:：]`, 'gi');
const isLabel = (text) => labels.has(compact(text.replace(/[:：]$/, '')));

/** 将 Word 中相邻的字段名与值配对，保留没有识别出的单元格。 */
function profileParts(line) {
  // PDF 可能将多项紧邻的文字合为一个片段，按完整标签切分，避免把“电子邮箱”拆成两段。
  const cells = line
    .replace(fieldLabel, '\t$&')
    .replace(/[,，;；] *\t/g, '\t')
    .split(/[\t|｜]+/)
    .map((cell) => cell.trim())
    .filter(Boolean);
  const parts = [];
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    const label = cell.replace(/[:：]$/, '');
    const next = cells[index + 1];
    if (isLabel(cell) && next && !labels.has(compact(next.split(/[:：]/)[0]))) {
      parts.push(`${label}：${cells[index + 1]}`);
      index += 1;
    } else {
      parts.push(cell);
    }
  }
  return parts;
}

/**
 * 只从个人信息区域提取字段。重复字段以第一项为准，其他值和未能识别的文字仍由用户编辑。
 * @param {string[]} lines 模块前的资料或明确标出的个人信息。
 * @param {Resume['basic']} existing 已从前面模块提取的资料。
 * @returns {{basic:Resume['basic'], remaining:string[]}} 补全的资料和未映射的原文。
 */
export function readProfile(lines, existing) {
  const basic = { ...existing };
  const remaining = [];
  function set(key, value) {
    if (!value || value.length > 100 || (basic[key] && basic[key] !== value)) {
      return false;
    }
    basic[key] = value;
    return true;
  }

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index];
    if (isLabel(line) && lines[index + 1] && !isLabel(lines[index + 1])) {
      line = `${line}\t${lines[index + 1]}`;
      index += 1;
    }
    const contactLine = phone.test(line) || email.test(line);
    const hasExperience = /\d+年工作经验/.test(line);
    const rest = [];
    for (const part of profileParts(line)) {
      const label =
        part.match(/^([^:：]{1,16})[:：]\s*(.+)$/) ??
        part.match(/^(\S{2,8})\s+(.+)$/) ??
        part.match(/^(姓名)([\u4e00-\u9fff]{2,5})$/);
      const key = label && labels.get(compact(label[1]));
      if (key && key !== 'phone' && key !== 'email') {
        const value =
          key === 'name'
            ? label[2].replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '$1')
            : label[2];
        if (!set(key, value)) {
          rest.push(part);
        }
        continue;
      }
      let value = key ? label[2] : part;
      for (const [field, pattern] of [
        ['email', email],
        ['phone', phone],
      ]) {
        const match = value.match(pattern);
        if (match && set(field, match[0])) {
          value = value.replace(match[0], '').trim();
        }
      }
      if (
        /^[\d.]+年(?:工作)?经验$/.test(value) &&
        set('experience', value.replace(/(?:工作)?经验$/, ''))
      ) {
        continue;
      }
      // 简页 PDF 的联系方式同行用图标表示城市，普通段落中的短词不猜作地名。
      if (
        contactLine &&
        /^[\u4e00-\u9fff]{2,7}$/.test(value) &&
        (value.endsWith('市') || (basic.phone && basic.email && hasExperience)) &&
        set('city', value)
      ) {
        continue;
      }
      if (value) {
        rest.push(value === label?.[2] ? part : value);
      }
    }
    if (rest.length) {
      remaining.push(rest.join('\t'));
    }
  }
  // 简页导出的姓名可能因字距被拆开，缺少联系方式时不猜测正文首行是姓名。
  if (!basic.name && (basic.phone || basic.email || basic.role)) {
    const name = remaining[0]?.replace(/\s/g, '');
    if (name && /^[\u4e00-\u9fff]{2,4}$/.test(name) && !labels.has(name)) {
      basic.name = name;
      remaining.shift();
    }
  }
  return { basic, remaining };
}

// 日期只作为经历标题的边界，正文中的单个年份和百分比不参与拆分。
const date = String.raw`(?:19|20)\d{2}(?:\s*[./年-]\s*(?:1[0-2]|0?[1-9])月?|年)?`;
const periodPattern = new RegExp(
  `${date}\\s*(?:[-—–~～至到]+|to)\\s*(?:${date}|至今|今|现在|present|now)`,
  'i',
);

function entryFields(line) {
  const columns = line
    .split(/[\t|｜]+| {2,}/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (columns.length === 1) {
    const parts = line.match(/^(.+?(?:公司|集团|大学|学院|学校|研究院|银行))\s+(.+)$/);
    if (parts) {
      return parts.slice(1);
    }
  }
  return columns;
}

/**
 * @param {string[]} lines 一组经历的原始行。
 * @returns {{title:string, role:string, period:string, text:string}[]} 标题字段无法可靠拆分时保留在正文。
 */
export function readExperiences(lines) {
  const items = [];
  let current = { title: '', role: '', period: '', text: '' };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const match = line.length <= 300 && line.match(periodPattern);
    if (
      match &&
      !/[。！？；]/.test(line) &&
      (line.startsWith(match[0]) || line.endsWith(match[0]) || /[\t|｜]/.test(line))
    ) {
      const period = match[0];
      const parts = entryFields(line.replace(period, '\t').trim());
      const [title = '', ...roles] = parts;
      const role = roles.join(' / ');
      if (title.length <= 100 && role.length <= 100 && period.length <= 100) {
        if (current.period || current.text) {
          items.push(current);
        }
        current = { title, role, period, text: '' };
        continue;
      }
    }
    if (current.period && !current.title && !current.text && line.length <= 100) {
      const parts = entryFields(line);
      const role = parts.slice(1).join(' / ');
      if (role.length <= 100 && (parts.length > 1 || /(?:公司|大学|学院|集团)$/.test(line))) {
        current.title = parts[0];
        current.role = role;
        continue;
      }
    }
    // 常见 Word 排版会把任职时间放在公司名下一行。
    const next = lines[index + 1];
    if (
      line.length <= 100 &&
      next?.length <= 100 &&
      next.match(periodPattern)?.[0] === next &&
      /(?:公司|集团|大学|学院|研究院|银行)(?:\s|$)/.test(line)
    ) {
      const [title, ...roles] = entryFields(line);
      const role = roles.join(' / ');
      if (role.length <= 100) {
        if (current.period || current.text) {
          items.push(current);
        }
        current = { title, role, period: next, text: '' };
        index += 1;
        continue;
      }
    }
    current.text += (current.text ? '\n' : '') + line;
  }
  if (current.period || current.text) {
    items.push(current);
  }
  return items;
}
