import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Camera,
  Eye,
  EyeOff,
  GripVertical,
  Trash2,
  ArrowUp,
  ArrowDown,
  UserRound,
} from 'lucide-react';
import {
  BASIC_FIELDS,
  SECTION_TYPES,
  entry,
  section,
  reorder,
  MAX_SECTIONS,
  MAX_ITEMS,
} from './data.js';
import { SECTION_ICONS } from './section-icons.js';
import { IconButton } from './IconButton.jsx';
import { readPhoto } from './import.js';

/** @import { Resume, ResumeSection, EditResume, SelectSection, Notify } from './types' */

/**
 * @param {{
 *   label: string,
 *   value: string,
 *   change: (value: string) => void,
 *   placeholder?: string,
 *   maxLength?: number
 * }} props 文本输入项。
 */
function Field({ label, value, change, placeholder, maxLength = 100 }) {
  return (
    <label>
      {label}
      <input
        maxLength={maxLength}
        value={value}
        placeholder={placeholder || `请输入${label}`}
        onChange={(event) => change(event.target.value)}
      />
    </label>
  );
}

/**
 * @param {{
 *   basic: Resume['basic'],
 *   update: (value: Resume['basic']) => void,
 *   notify: Notify
 * }} props 基本信息和照片。
 */
function Basic({ basic, update, notify }) {
  const [more, setMore] = useState(false);
  const photo = useRef(null);
  const [file, setFile] = useState(/** @type {File | null} */ (null));

  // 读取照片期间用户仍可编辑姓名等字段，合并时应以最新表单为准。
  const latest = useRef({ basic, update, notify });
  useLayoutEffect(() => {
    latest.current = { basic, update, notify };
  }, [basic, update, notify]);
  useEffect(() => {
    if (!file) {
      return undefined;
    }
    let active = true;
    readPhoto(file)
      .then((source) => {
        if (active) {
          latest.current.update({ ...latest.current.basic, photo: source });
          setFile(null);
        }
      })
      .catch(() => {
        if (active) {
          latest.current.notify('请选择 12 MB 以内的有效照片');
          setFile(null);
        }
      });
    return () => {
      active = false;
    };
  }, [file]);
  const field = (key) => (
    <Field
      key={key}
      label={BASIC_FIELDS[key]}
      value={basic[key] || ''}
      change={(value) => update({ ...basic, [key]: value })}
    />
  );
  return (
    <div className="basic-form">
      <div className="primary-fields">
        <div>
          {field('name')}
          {field('role')}
        </div>
        <div className="photo">
          <button
            type="button"
            className="face"
            title="更换证件照"
            onClick={() => photo.current.click()}
          >
            {basic.photo ? <img src={basic.photo} alt="证件照" /> : <UserRound size={34} />}
            <span>
              <Camera size={15} />
              {basic.photo ? '更换' : '上传'}
            </span>
          </button>
          {basic.photo && (
            <IconButton
              icon={Trash2}
              label="移除照片"
              size={15}
              onClick={() => {
                setFile(null);
                update({ ...basic, photo: '' });
              }}
            />
          )}
          <input
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp"
            ref={photo}
            onChange={(event) => {
              const { target } = event;
              setFile(target.files[0] ?? null);
              target.value = '';
            }}
          />
        </div>
      </div>
      <div className="grid">
        {Object.keys(BASIC_FIELDS)
          .slice(2, more ? undefined : 6)
          .map(field)}
      </div>
      <button type="button" className="link" onClick={() => setMore(!more)}>
        {more ? <ChevronUp size={16} /> : <Plus size={16} />}
        {more ? '收起更多信息' : '添加更多信息'}
      </button>
    </div>
  );
}

/**
 * 模块类型决定条目的字段名称，纯文本条目省略标题和时间输入框。
 * @param {{
 *   moduleData: ResumeSection,
 *   update: (patch: Partial<ResumeSection>) => void,
 *   remove: () => void
 * }} props 模块及编辑操作。
 */
function Items({ moduleData, update, remove }) {
  const [, titleLabel, roleLabel] = SECTION_TYPES[moduleData.type];
  function edit(id, patch) {
    update({
      items: moduleData.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  }
  return (
    <div className="items">
      <div className="row">
        <Field
          label="模块名称"
          value={moduleData.name}
          maxLength={40}
          change={(name) => update({ name })}
        />
        <IconButton icon={Trash2} label="移除模块" onClick={remove} />
      </div>
      {moduleData.items.map((item, index) => (
        <div className="item" key={item.id}>
          <div className="row">
            <strong>第 {index + 1} 条</strong>
            <IconButton
              icon={ArrowUp}
              label="上移条目"
              disabled={!index}
              onClick={() => update({ items: reorder(moduleData.items, index, index - 1) })}
            />
            <IconButton
              icon={ArrowDown}
              label="下移条目"
              disabled={index === moduleData.items.length - 1}
              onClick={() => update({ items: reorder(moduleData.items, index, index + 1) })}
            />
            <IconButton
              icon={Trash2}
              label="移除条目"
              onClick={() =>
                update({ items: moduleData.items.filter((entryItem) => entryItem.id !== item.id) })
              }
            />
          </div>
          {titleLabel && (
            <>
              <Field
                label={titleLabel}
                value={item.title}
                change={(title) => edit(item.id, { title })}
              />
              <div className="grid">
                <Field
                  label={roleLabel}
                  value={item.role}
                  change={(role) => edit(item.id, { role })}
                />
                <Field
                  label="起止时间"
                  placeholder="2024.09 - 至今"
                  value={item.period}
                  change={(period) => edit(item.id, { period })}
                />
              </div>
            </>
          )}
          <label>
            详细描述
            <textarea
              rows={6}
              maxLength={60000}
              value={item.text}
              placeholder="输入内容，换行分段"
              onChange={(event) => edit(item.id, { text: event.target.value })}
            />
          </label>
        </div>
      ))}
      <button
        type="button"
        className="add-item"
        disabled={moduleData.items.length >= MAX_ITEMS}
        onClick={() => update({ items: [...moduleData.items, entry()] })}
      >
        <Plus size={16} />
        添加一条
      </button>
    </div>
  );
}

/**
 * 基本信息固定在最上方，拖动与键盘排序均直接使用正文模块的下标。
 * @param {{
 *   doc: Resume,
 *   change: EditResume,
 *   open: string | null,
 *   select: SelectSection,
 *   notify: Notify
 * }} props 编辑器数据和操作。
 */
export function Content({ doc, change, open, select, notify }) {
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState(null);
  const { sections } = doc;
  const basicOpen = open === 'basic';

  function move(from, to) {
    if (from === null) {
      return;
    }
    const sorted = reorder(sections, from, to);
    if (sorted !== sections) {
      change({ sections: sorted });
    }
  }
  function addSection(type) {
    const item = section(type);
    change({ sections: [...sections, item] });
    setAdding(false);
    select(item.id);
  }
  function removeSection(id) {
    change({ sections: sections.filter((item) => item.id !== id) });
    select(null);
    notify('模块已移除，可从顶部撤销');
  }
  const toggleBasic = () => select(basicOpen ? null : 'basic');
  return (
    <>
      <div className="panel-title">
        <h2>简历内容</h2>
        <button
          type="button"
          className="link"
          disabled={sections.length >= MAX_SECTIONS}
          aria-expanded={adding}
          onClick={() => setAdding(!adding)}
        >
          <Plus size={17} />
          添加模块
        </button>
      </div>
      {adding && (
        <div className="module-picker">
          {Object.entries(SECTION_TYPES).map(([type, [name]]) => (
            <button type="button" key={type} onClick={() => addSection(type)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <section id="edit-basic" className={basicOpen ? 'module active' : 'module'}>
        <div className="module-title">
          <button type="button" className="expand" aria-expanded={basicOpen} onClick={toggleBasic}>
            <UserRound size={19} />
            基本信息
          </button>
          <IconButton
            icon={basicOpen ? ChevronUp : ChevronDown}
            label={basicOpen ? '收起' : '展开'}
            onClick={toggleBasic}
          />
        </div>
        {basicOpen && (
          <Basic basic={doc.basic} update={(basic) => change({ basic })} notify={notify} />
        )}
      </section>
      {sections.map((moduleData, index) => {
        const { id, type, name, hidden } = moduleData;
        const active = open === id;
        const Icon = SECTION_ICONS[type];
        const update = (patch) =>
          change({
            sections: sections.map((item) => (item.id === id ? { ...item, ...patch } : item)),
          });
        const toggle = () => select(active ? null : id);
        const handleKeyDown = (event) => {
          if (!['ArrowUp', 'ArrowDown'].includes(event.key)) {
            return;
          }
          event.preventDefault();
          move(index, event.key === 'ArrowUp' ? index - 1 : index + 1);
        };
        return (
          <section
            key={id}
            id={`edit-${id}`}
            className={`module${active ? ' active' : ''}${hidden ? ' muted' : ''}`}
            onDragOver={(event) => {
              if (drag !== null) {
                event.preventDefault();
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              move(drag, index);
              setDrag(null);
            }}
          >
            <div className="module-title">
              <button type="button" className="expand" aria-expanded={active} onClick={toggle}>
                <Icon size={19} />
                {name || '未命名模块'}
              </button>
              <button
                type="button"
                className="icon handle"
                title="拖动排序，或用方向键调整"
                draggable
                onDragStart={(event) => {
                  setDrag(index);
                  event.dataTransfer.setData('text/plain', id);
                }}
                onDragEnd={() => setDrag(null)}
                onKeyDown={handleKeyDown}
              >
                <GripVertical size={17} />
              </button>
              {active && (
                <>
                  <IconButton
                    icon={ArrowUp}
                    label="上移模块"
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    label="下移模块"
                    disabled={index === sections.length - 1}
                    onClick={() => move(index, index + 1)}
                  />
                </>
              )}
              <IconButton
                icon={hidden ? EyeOff : Eye}
                label={hidden ? '显示模块' : '隐藏模块'}
                onClick={() => update({ hidden: !hidden })}
              />
              <IconButton
                icon={active ? ChevronUp : ChevronDown}
                label={active ? '收起' : '展开'}
                onClick={toggle}
              />
            </div>
            {active && (
              <Items moduleData={moduleData} update={update} remove={() => removeSection(id)} />
            )}
          </section>
        );
      })}
    </>
  );
}
