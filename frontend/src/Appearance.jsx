import React from 'react';
import { Check, RotateCcw, PenLine } from 'lucide-react';
import { DEFAULT_STYLE, FONTS, THEMES, STYLE_LIMITS } from './data.js';

/** @import { ResumeStyle } from './types' */

/**
 * @typedef {object} AppearanceProps
 * @property {ResumeStyle} style 当前排版。
 * @property {(patch: Partial<ResumeStyle>) => void} update 保存调整过的样式字段。
 */

/**
 * 使用固定示例内容展示各模板的版式，预览色跟随当前简历。
 * @param {AppearanceProps} props 当前模板及切换回调。
 */
export function Templates({ style, update }) {
  const miniStyle = /** @type {React.CSSProperties} */ ({ '--ink': style.color });
  return (
    <>
      <div className="panel-title">
        <h2>简历模板</h2>
      </div>
      <div className="templates">
        {Object.entries(THEMES).map(([key, title]) => (
          <button
            type="button"
            key={key}
            className={style.theme === key ? 'chosen' : ''}
            onClick={() => update({ theme: key })}
          >
            <div className={`mini ${key}`} style={miniStyle}>
              <header>
                <b>林知夏</b>
                <small>求职意向 · 产品经理</small>
              </header>
              {['教育背景', '工作经历', '项目经历'].map((label) => (
                <div key={label}>
                  <b>{label}</b>
                  <p />
                  <p />
                  <p />
                </div>
              ))}
            </div>
            {title}
            {style.theme === key && <Check size={16} />}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * 排版选项与导入校验共用范围。重置样式时保留当前模板。
 * @param {AppearanceProps} props 用户当前排版及增量修改回调。
 */
export function Styles({ style, update }) {
  return (
    <>
      <div className="panel-title">
        <h2>排版样式</h2>
        <button
          type="button"
          className="link"
          onClick={() => update({ ...DEFAULT_STYLE, theme: style.theme })}
        >
          <RotateCcw size={15} />
          恢复默认
        </button>
      </div>
      <div className="settings">
        <h3>主题色</h3>
        <div className="colors">
          {['#106454', '#244459', '#265bae', '#7454a1', '#ab4144', '#985422', '#242629'].map(
            (color) => (
              <button
                type="button"
                key={color}
                title={color}
                style={{ background: color }}
                onClick={() => update({ color })}
              >
                {style.color === color && <Check size={16} />}
              </button>
            ),
          )}
          <label title="自定义颜色">
            <PenLine size={15} />
            <input
              type="color"
              value={style.color}
              onChange={(event) => update({ color: event.target.value })}
            />
          </label>
        </div>
        <label>
          简历字体
          <select
            value={style.font}
            onChange={(event) => update({ font: Number(event.target.value) })}
          >
            {FONTS.map((font, index) => (
              <option key={font} value={index}>
                {font}
              </option>
            ))}
          </select>
        </label>
        {Object.entries(STYLE_LIMITS).map(([key, { name, min, max, step }]) => (
          <label key={key}>
            <span>
              {name}
              <b>
                {style[key]}
                {key === 'line' ? ' 倍' : ' px'}
              </b>
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={style[key]}
              onChange={(event) => update({ [key]: Number(event.target.value) })}
            />
          </label>
        ))}
      </div>
    </>
  );
}
