import { FIELD_WIDTHS, inGrid, type Attribute, type FieldWidth } from '../../../domain/types';
import type { SetAttribute } from './shared';

/** The tinted DISPLAY strip: how the attribute is shown. Presentation only, no effect on the data or its validation. */
export function DisplaySection({ attr, set }: { attr: Attribute; set: SetAttribute }) {
  return (
    <div className="attr-display">
      <span className="section-tag" title="Presentation only: these settings don't change the data or how it is validated.">
        Display
      </span>
      <label
        className="inline"
        title="Share of the row this field takes in the record form. Fields sit side by side while they fit; on narrow screens they widen automatically."
      >
        Form width
        <select value={attr.width ?? ''} onChange={(e) => set({ width: (e.target.value || undefined) as FieldWidth | undefined })}>
          <option value="">Full</option>
          {FIELD_WIDTHS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      </label>
      <label className="inline" title="Start this field on a new row of the record form, even when it would fit next to the previous one.">
        <input type="checkbox" checked={!!attr.newLine} onChange={(e) => set({ newLine: e.target.checked || undefined })} />
        New line
      </label>
      <label className="inline" title="Show as a column in the Maintenance grid (lists are hidden unless ticked). Search covers all attributes either way.">
        <input type="checkbox" checked={inGrid(attr)} onChange={(e) => set({ showInGrid: e.target.checked })} />
        Show in grid
      </label>
    </div>
  );
}
