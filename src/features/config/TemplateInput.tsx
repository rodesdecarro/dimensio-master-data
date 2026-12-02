import { useState } from 'react';
import { RichText } from '../../components/RichText';
import type { Rich } from '../../domain/template';
import { analyzeTemplate, COLORS, type FieldCheck } from '../../domain/templateLang';
import type { Attribute } from '../../domain/types';

interface Props {
  label: string;
  value: string;
  onChange(v: string): void;
  /** the attributes whose keys can be used as fields (one-click buttons) */
  attrs: Attribute[];
  /** which fields and paths are valid (fieldPathChecker); default: the keys of `attrs`, without paths */
  fieldCheck?: FieldCheck;
  placeholder?: string;
  /** rendered example, e.g. from the first record */
  preview?: Rich;
}

/** Display template editor: text input, one-click fields and formatting, live checks and preview, syntax help. */
export function TemplateInput({ label, value, onChange, attrs, fieldCheck, placeholder, preview }: Props) {
  const [help, setHelp] = useState(false);
  const { errors } = analyzeTemplate(value, fieldCheck ?? attrs.map((a) => a.key));
  const insert = (s: string) => onChange(value + s);

  return (
    <div className="template-input">
      <label className="mini grow">
        {label}
        <input
          value={value}
          placeholder={placeholder}
          aria-invalid={errors.length > 0 || undefined}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
        />
      </label>
      <div className="template-help">
        <span className="muted small">Insert:</span>
        {attrs
          .filter((a) => a.key)
          .map((a) => (
            <button key={a.id} type="button" className="chip" onClick={() => insert(`{${a.key}}`)}>
              {`{${a.key}}`}
            </button>
          ))}
        <span className="chip-sep" />
        <button type="button" className="chip" title="Bold" onClick={() => insert('[b][/b]')}>
          <b>B</b>
        </button>
        <button type="button" className="chip" title="Italic" onClick={() => insert('[i][/i]')}>
          <i>I</i>
        </button>
        <button type="button" className="chip" title="Colour" onClick={() => insert('[color=gray][/color]')}>
          <span style={{ color: COLORS.red }}>A</span>
        </button>
        <button type="button" className="chip" title="Condition" onClick={() => insert('{IF(condition, "then", "else")}')}>
          IF
        </button>
        <button type="button" className="link small" onClick={() => setHelp((h) => !h)}>
          {help ? 'Hide help' : 'Syntax help'}
        </button>
      </div>
      {errors.map((e, i) => (
        <div key={i} className="error">
          {e}
        </div>
      ))}
      {preview && errors.length === 0 && (
        <div className="small">
          Preview: <RichText value={preview} className="template-preview" />
        </div>
      )}
      {help && <SyntaxHelp />}
    </div>
  );
}

function SyntaxHelp() {
  return (
    <div className="syntax-help small">
      <table>
        <tbody>
          <tr>
            <td>
              <code>{'{Alias}'}</code>
            </td>
            <td>a field's value (a Reference shows the target's own display template)</td>
          </tr>
          <tr>
            <td>
              <code>{'{Child_Entity.Currency.Code}'}</code>
            </td>
            <td>an attribute of the record a Reference points to, through as many References as needed</td>
          </tr>
          <tr>
            <td>
              <code>[b]…[/b] [i]…[/i] [u]…[/u]</code>
            </td>
            <td>bold, italic, underline</td>
          </tr>
          <tr>
            <td>
              <code>[color=red]…[/color]</code>
            </td>
            <td>
              colour:{' '}
              {Object.keys(COLORS)
                .filter((c) => c !== 'grey')
                .join(', ')}{' '}
              or <code>#rrggbb</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>{'{IF(Multiplier = 1, "(+)", "(-)")}'}</code>
            </td>
            <td>Excel-style formula: = &lt;&gt; &lt; &gt; &lt;= &gt;=, &amp; joins text, + − * /</td>
          </tr>
          <tr>
            <td>
              <code>IF IFS SWITCH AND OR NOT ISBLANK ROUND ABS UPPER LOWER</code>
            </td>
            <td>functions (TRUE / FALSE, "text", numbers)</td>
          </tr>
          <tr>
            <td>
              <code>{'{SWITCH(Type.Code, "PC", "blue", "CC", "teal", "gray")}'}</code>
            </td>
            <td>the result for the first match; the last argument (optional) when nothing matches</td>
          </tr>
          <tr>
            <td>
              <code>{'[color={IF(Multiplier < 0, "red", "green")}]…[/color]'}</code>
            </td>
            <td>conditional colour</td>
          </tr>
          <tr>
            <td>
              <code>\{'{'} \[</code>
            </td>
            <td>a literal brace or bracket</td>
          </tr>
        </tbody>
      </table>
      <p className="muted">
        Example: <code>{'{IFS(Multiplier = 1, "(+)", Multiplier = -1, "(-)", TRUE, "(x" & Multiplier & ")")} {Child_Account}'}</code>
      </p>
    </div>
  );
}
