import { css } from "lit";
import type { ColorsConfig } from "../model/config";

const NOCTURNE: Record<string, string> = {
  "--efc-accent": "#9184d9",
  "--efc-flow": "#b5abfc",
  "--efc-inactive": "#75798c",
  "--efc-bar": "#b5abfc",
  "--efc-text": "#e9e9ed",
  "--efc-muted": "#9397ab",
  "--efc-line": "#3f424d",
};

/**
 * Inline CSS variables for the host element.
 * Precedence: colors.* > preset > HA theme (see :host defaults) > Nocturne fallback.
 */
export function colorVars(c: ColorsConfig | undefined): string {
  const vars: Record<string, string> = c?.preset === "nocturne" ? { ...NOCTURNE } : {};
  const set = (k: string, v?: string) => {
    if (v && v !== "theme") vars[k] = v;
  };
  set("--efc-accent", c?.accent);
  set("--efc-flow", c?.flow);
  set("--efc-inactive", c?.inactive);
  set("--efc-bar", c?.bar);
  set("--efc-bg", c?.background);
  set("--efc-text", c?.text);
  return Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

export const cardStyles = css`
  :host,
  ha-card {
    --_accent: var(--efc-accent, var(--primary-color, #9184d9));
    --_flow: var(--efc-flow, var(--primary-color, #b5abfc));
    --_inactive: var(--efc-inactive, var(--disabled-text-color, #75798c));
    --_bar: var(--efc-bar, var(--primary-color, #b5abfc));
    --_bg: var(--efc-bg, transparent);
    --_ground: var(--efc-ground, transparent);
    --_text: var(--efc-text, var(--primary-text-color, #e9e9ed));
    --_muted: var(--efc-muted, var(--secondary-text-color, #9397ab));
    --_line: var(--efc-line, var(--divider-color, #3f424d));
    display: block;
  }
  ha-card {
    background: var(--_bg);
    color: var(--_text);
    padding: 16px 20px 20px;
    overflow: hidden;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 16px;
  }
  /* children may shrink below their content, so the badges wrap instead of leaving the card (320 px) */
  header > * {
    min-width: 0;
  }
  /* the title keeps its width: the badges wrap beside it instead of running over it */
  header > div:first-child {
    flex: none;
    max-width: 60%;
    min-width: min-content;
  }
  h2 {
    margin: 0;
    font-size: 1.3em;
    font-weight: 600;
  }
  .modes {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 0 0 8px;
  }
  .modes button {
    background: none;
    border: 1px solid var(--_line);
    border-radius: 8px;
    color: var(--_muted);
    cursor: pointer;
    font: inherit;
    font-size: 0.85em;
    padding: 4px 12px;
  }
  .modes button.on {
    background: color-mix(in srgb, var(--_accent) 25%, transparent);
    border-color: var(--_accent);
    color: var(--_text);
  }
  /* mode switch and view switch side by side (the view switch only exists with two views or more) */
  .switches {
    align-items: flex-start;
    display: flex;
    gap: 8px;
    margin: 0 0 8px;
  }
  .switches .modes {
    margin: 0;
  }
  .views {
    display: flex;
    gap: 4px;
    margin-left: auto;
  }
  .views button {
    align-items: center;
    background: none;
    border: 1px solid var(--_line);
    border-radius: 8px;
    color: var(--_muted);
    cursor: pointer;
    display: inline-flex;
    padding: 3px 8px;
    --mdc-icon-size: 18px;
  }
  .views button.on {
    background: color-mix(in srgb, var(--_accent) 25%, transparent);
    border-color: var(--_accent);
    color: var(--_text);
  }
  .modes .status {
    color: var(--_muted);
    font-size: 0.8em;
    margin-left: 8px;
  }
  .modes .status.warn {
    color: var(--warning-color, #ffb74d);
  }
  .path {
    color: var(--_muted);
    font-size: 0.9em;
    margin-top: 4px;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: flex-end;
  }
  .badge {
    background: color-mix(in srgb, var(--_accent) 30%, transparent);
    border-radius: 8px;
    padding: 6px 12px;
    font-size: 0.85em;
    font-weight: 600;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .scroll {
    overflow-x: auto;
    overflow-y: hidden;
  }
  .graph {
    position: relative;
  }
  svg.lines {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
  }
  path.line {
    fill: none;
    stroke: var(--_inactive);
    opacity: 0.55;
    stroke-linecap: round;
  }
  path.line.active {
    stroke: var(--_flow);
    opacity: 1;
  }
  path.line.flowing {
    stroke-dasharray: 4 8;
    animation: flow var(--dur, 2s) linear infinite;
  }
  /* paused while the card is scrolled out of view (see detailed-energy-card.ts) */
  :host(.offscreen) path.line.flowing {
    animation-play-state: paused;
  }
  path.line.flowing.reverse {
    animation-direction: reverse;
  }
  @keyframes flow {
    to {
      stroke-dashoffset: -12;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    path.line.flowing {
      animation: none;
    }
  }
  .node {
    position: absolute;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    padding: 0;
    cursor: pointer;
    text-align: center;
    max-width: 120px;
  }
  /* a pill is as wide as its name and value (a consumer pill is capped at its slot), not at the 120 px of a circle's label */
  .node.pillnode {
    max-width: none;
  }
  .node:focus-visible {
    outline: 2px solid var(--_accent);
    outline-offset: 2px;
    border-radius: 8px;
  }
  .circle {
    --c: var(--node-color, var(--_accent));
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    border-radius: 50%;
    border: 1.5px solid var(--_line);
    background: var(--_ground);
    --mdc-icon-size: 24px;
  }
  /* the compact view (options.compact): circles of 40 px with their border (38 + 2), 56 px in the normal view */
  .compact .circle,
  .compact .circle.room {
    width: 38px;
    height: 38px;
    --mdc-icon-size: 20px;
  }
  .compact .circle.home {
    width: 48px;
    height: 48px;
  }
  /* the value goes under the name: three floors fit on a phone */
  .compact .pill,
  .pill.stacked {
    line-height: 1.25;
    padding: 5px 10px;
    text-align: center;
  }
  .compact .pill small,
  .pill.stacked small {
    display: block;
    margin: 0;
  }
  .circle.selected,
  .circle.source {
    border-color: var(--c);
  }
  .circle.selected {
    box-shadow: 0 0 14px color-mix(in srgb, var(--c) 55%, transparent);
  }
  .circle.home {
    width: 66px;
    height: 66px;
    border-color: var(--_accent);
    box-shadow: 0 0 18px color-mix(in srgb, var(--_accent) 40%, transparent);
    font-weight: 600;
    font-size: 0.85em;
    align-content: center;
  }
  /* options.show_source_mix: a ring of the shares of the sources over the border of the home circle (the circle keeps its size) */
  .circle.home.mixring::before {
    content: "";
    position: absolute;
    inset: -1.5px;
    border-radius: 50%;
    background: var(--mix);
    padding: 4px;
    pointer-events: none;
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  }
  .compact .circle.home.mixring::before {
    padding: 3px;
  }
  /* options.home_color_by_source: icon, border and glow of the home circle in the color of the largest source (set as the text color) */
  .circle.home.sourcecolor {
    border-color: currentColor;
    box-shadow: 0 0 18px color-mix(in srgb, currentColor 40%, transparent);
  }
  .mix-legend {
    display: flex;
    flex-direction: column;
    gap: 2px;
    right: calc(100% + 10px);
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    color: var(--_muted);
    font-size: 0.75em;
    font-weight: 400;
    line-height: 14px;
    text-align: right;
    white-space: nowrap;
  }
  .mix-row {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
  }
  .mix-row i {
    border-radius: 50%;
    flex: none;
    height: 8px;
    width: 8px;
  }
  .mix-name {
    max-width: 80px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mix-row b {
    color: var(--primary-text-color, inherit);
    font-weight: 600;
  }
  /* own meter of a room or a floor: a small icon at the circle / after the value; a warning in the warning color */
  .circle {
    position: relative;
  }
  .meter {
    --mdc-icon-size: 14px;
    color: var(--_muted);
  }
  .circle .meter {
    background: var(--ha-card-background, var(--card-background-color, #1c1c1c));
    border-radius: 50%;
    position: absolute;
    right: -6px;
    top: -4px;
  }
  .pill .meter {
    margin-left: 6px;
    vertical-align: -2px;
  }
  /* a stacked pill has no room after the value: the mark sits in its corner */
  .pill.stacked {
    position: relative;
  }
  .pill.stacked .meter {
    position: absolute;
    right: 3px;
    top: 3px;
    margin: 0;
  }
  .meter.warn,
  .row.excess .name {
    color: var(--warning-color, #ffb74d);
  }
  .row.excess ha-icon {
    --mdc-icon-size: 16px;
    vertical-align: -3px;
  }
  .circle.room {
    width: 42px;
    height: 42px;
    --mdc-icon-size: 20px;
  }
  /* all pills of the floor row are as wide as the widest one (--pill-w, set by equalizePills) */
  .pill {
    box-sizing: border-box;
    min-width: min(var(--pill-w, 0px), var(--pill-max, 100vw));
    padding: 9px 20px;
    border: 1.5px solid var(--_line);
    border-radius: 10px;
    background: var(--_ground);
    font-weight: 600;
    white-space: nowrap;
  }
  /* a consumer directly under the home: like a floor, but nothing to select and a name that is cut when the row is full */
  .pill.direct {
    display: block;
    overflow: hidden;
    border-style: dashed;
  }
  .pill.direct .dname {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pill.direct:not(.stacked) {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 4px;
  }
  .pill.selected {
    border-color: var(--_accent);
    box-shadow: 0 0 14px color-mix(in srgb, var(--_accent) 45%, transparent);
  }
  /*
   * Icon and name of a floor: centred against each other in a flex box, whatever baseline Home Assistant's
   * <ha-icon> has. A pill with the value next to the name (and no second value under it) is itself a centred
   * flex row instead: name and value share their baseline, the icon and the meter mark sit in the middle.
   */
  .pill .pname {
    display: inline-flex;
    align-items: center;
  }
  .pill.inline {
    display: flex;
    align-items: baseline;
    justify-content: center;
  }
  .pill.inline > .pname {
    display: contents;
  }
  .pill.inline ha-icon {
    align-self: center;
  }
  .pill .picon {
    --mdc-icon-size: 16px;
    display: inline-flex;
    margin-right: 6px;
    color: var(--node-color, var(--_muted));
  }
  .pill small {
    font-weight: 400;
    color: var(--_muted);
    margin-left: 4px;
  }
  /* nodes and consumers that draw no power are shown faded */
  /* hidden behind the selected element (options.focus_selected): not clickable */
  .node.ghost {
    pointer-events: none;
  }
  .node.idle {
    opacity: 0.45;
  }
  /* list rows are faded through the muted text color and a lighter bar instead of opacity, which would push the text below readable contrast */
  .row.idle .name,
  .row.idle .val {
    color: var(--_muted);
  }
  .row.idle .bar {
    opacity: 0.45;
  }
  .label {
    color: var(--_muted);
    font-size: 0.85em;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* narrow room columns (many rooms, small displays): smaller labels, names are cut with an ellipsis instead of running into the neighbour */
  .node.tight .label {
    font-size: 0.75em;
  }
  .value {
    font-weight: 600;
    white-space: nowrap;
  }
  /* timeline (options.view / views) */
  .timeline {
    display: grid;
    gap: 8px;
  }
  .kpis {
    color: var(--_muted);
    display: flex;
    flex-wrap: wrap;
    font-size: 0.8em;
    gap: 6px 18px;
  }
  .kpi b {
    color: var(--_text);
    display: block;
    font-size: 1.35em;
    font-weight: 600;
  }
  .kpi b.up {
    color: var(--warning-color, #ffb74d);
  }
  .kpi b.down {
    color: var(--success-color, #81c784);
  }
  .chart {
    display: block;
    overflow: visible;
  }
  .chart .grid {
    stroke: var(--_line);
    stroke-width: 0.6;
  }
  .chart .axis {
    fill: var(--_muted);
    font-size: 10px;
  }
  .chart .prev {
    fill: none;
    opacity: 0.8;
    stroke: var(--_muted);
    stroke-dasharray: 2 2;
    stroke-width: 0.9;
  }
  .chart .lastyear {
    stroke: #f06292;
    stroke-linecap: round;
    stroke-width: 2;
  }
  .chart .forecast {
    fill: none;
    stroke: #ff9800;
    stroke-dasharray: 5 3;
    stroke-linecap: round;
    stroke-width: 2;
  }
  .chart .now {
    stroke: var(--_accent);
    stroke-width: 1;
  }
  .chart .now-label {
    fill: var(--_accent);
    font-size: 10px;
  }
  .timeline-loading {
    color: var(--_muted);
    font-size: 0.85em;
    padding: 40px 0;
    text-align: center;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }
  .legend-item {
    align-items: center;
    background: none;
    border: none;
    color: var(--_muted);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: 0.8em;
    gap: 6px;
    padding: 2px 0;
  }
  .legend-item:disabled,
  .legend-item.prev-key {
    cursor: default;
  }
  .legend-item i {
    border-radius: 3px;
    display: inline-block;
    height: 10px;
    width: 10px;
  }
  .forecast-key i {
    background: none !important;
    border-top: 2px dashed #ff9800;
    border-radius: 0;
    height: 0;
    margin-top: 5px;
  }
  .year-key i {
    background: none !important;
    border-top: 2px solid #f06292;
    border-radius: 0;
    height: 0;
    margin-top: 5px;
  }
  .legend-item.year-key {
    cursor: default;
  }
  .prev-key i {
    border: 1px dashed var(--_muted);
  }
  /* Sankey diagram (options.view: sankey) */
  .sankey-chart .sk-band {
    fill: none;
  }
  .sankey-chart .sk-node.sk-pick {
    cursor: pointer;
  }
  .sankey-chart .sk-node.sk-sel {
    stroke: var(--_text);
    stroke-width: 1.5;
  }
  .sankey-chart .sk-node:focus-visible {
    outline: 2px solid var(--_accent);
  }
  .sankey-chart .sk-label {
    fill: var(--_text);
    font-size: 11px;
    paint-order: stroke;
    pointer-events: none;
    stroke: var(--ha-card-background, var(--card-background-color, #1c1c1c));
    stroke-linejoin: round;
    stroke-width: 3px;
  }
  .sankey-chart .sk-label.sk-value {
    fill: var(--_muted);
  }
  .sankey-empty {
    color: var(--_muted);
    font-size: 0.85em;
    padding: 40px 0;
    text-align: center;
  }
  /* arrows to browse the periods (energy mode) */
  .browse {
    align-items: center;
    display: inline-flex;
    gap: 4px;
    margin-left: 4px;
  }
  .browse .arrow:disabled {
    cursor: default;
    opacity: 0.35;
  }
  .browse-label {
    color: var(--_text);
    font-size: 0.85em;
    padding: 0 4px;
    white-space: nowrap;
  }
  /* consumer that runs all the time (options.standby_watts) */
  .standby {
    --mdc-icon-size: 14px;
    color: var(--_muted);
    vertical-align: -2px;
  }
  .crumb {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    padding: 0;
    text-decoration: underline dotted;
  }
  /* second value under a node (options.secondary_value); an empty line keeps the nodes of a level aligned */
  .second {
    color: var(--_muted);
    font-size: 0.75em;
    line-height: 12px;
    min-height: 12px;
    white-space: nowrap;
  }
  /* options.show_origin: ring, legend and hint of the origin, and bars split by origin */
  .origin {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 6px 0 10px;
  }
  .origin-main {
    align-items: center;
    display: flex;
    gap: 16px;
  }
  .origin-ring {
    border-radius: 50%;
    flex: none;
    height: 64px;
    -webkit-mask: radial-gradient(circle, transparent 0 20px, #000 21px);
    mask: radial-gradient(circle, transparent 0 20px, #000 21px);
    width: 64px;
  }
  .origin-legend {
    display: flex;
    flex-direction: column;
    font-size: 0.85em;
    gap: 3px;
  }
  .origin-best {
    align-items: flex-start;
    background: color-mix(in srgb, #4caf50 14%, transparent);
    border-radius: 8px;
    display: flex;
    font-size: 0.8em;
    gap: 8px;
    line-height: 1.4;
    padding: 8px 10px;
  }
  .origin-best ha-icon {
    --mdc-icon-size: 18px;
    color: #81c784;
    flex: none;
  }
  .bar.origin {
    height: 6px;
  }
  .bar.origin .origin-strip {
    border-radius: inherit;
    display: flex;
    height: 100%;
    overflow: hidden;
  }
  .bar.origin .origin-strip i {
    display: block;
    height: 100%;
  }
  /* options.show_surplus: banner while power is fed into the grid */
  /* options.show_hints: readings that do not add up */
  .hints {
    color: var(--_muted);
    font-size: 0.8em;
    margin: 0 16px 8px;
  }
  .hint {
    align-items: flex-start;
    display: flex;
    gap: 6px;
  }
  .hint ha-icon {
    --mdc-icon-size: 16px;
    color: var(--warning-color, #ffb74d);
    flex: none;
  }
  .surplus {
    align-items: center;
    background: color-mix(in srgb, #ff9800 18%, var(--_bg, transparent));
    border: 1px solid color-mix(in srgb, #ff9800 45%, transparent);
    border-radius: 10px;
    display: flex;
    gap: 12px;
    margin: 4px 16px 10px;
    padding: 10px 14px;
  }
  .surplus ha-icon {
    --mdc-icon-size: 28px;
    color: #ffb74d;
    flex: none;
  }
  .surplus-title {
    color: #ffb74d;
    font-weight: 700;
  }
  .surplus-text {
    color: var(--_muted);
    font-size: 0.85em;
  }
  /* options.surplus_devices: idle consumers the surplus could run */
  .surplus-devices {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
    margin-top: 4px;
  }
  .surplus-chip {
    background: color-mix(in srgb, var(--_accent) 18%, transparent);
    border: none;
    border-radius: 10px;
    color: var(--_text);
    font: inherit;
    font-size: 0.8em;
    padding: 2px 8px;
  }
  button.surplus-chip {
    cursor: pointer;
  }
  .surplus-w {
    color: var(--_muted);
  }
  /* options.year_budget_kwh: the use since January against a yearly budget */
  .budget {
    border-top: 1px solid var(--_line, rgba(128, 128, 128, 0.25));
    margin: 8px 16px 0;
    padding-top: 8px;
  }
  .budget-bar {
    background: color-mix(in srgb, var(--_text) 14%, transparent);
    border-radius: 4px;
    height: 8px;
    margin: 6px 0 4px;
    overflow: visible;
    position: relative;
  }
  .budget-bar .used {
    background: var(--_accent);
    border-radius: 4px;
    bottom: 0;
    left: 0;
    position: absolute;
    top: 0;
    width: var(--used);
  }
  .budget-bar.over .used {
    background: var(--warning-color, #ffb74d);
  }
  .budget-bar .pace {
    background: var(--_text);
    border-radius: 1px;
    bottom: -3px;
    left: var(--pace);
    position: absolute;
    top: -3px;
    width: 2px;
  }
  .budget-text {
    font-size: 0.85em;
  }
  .budget-pace {
    color: var(--_muted);
    font-size: 0.75em;
  }
  .budget-pace.over {
    color: var(--warning-color, #ffb74d);
  }
  /* options.base_fee: the base fee as its own line with the sum of the costs */
  .fee {
    border-top: 1px dashed var(--_line, rgba(128, 128, 128, 0.25));
    margin-top: 4px;
    padding-top: 8px;
  }
  .fee-row,
  .fee-sum {
    align-items: baseline;
    display: grid;
    gap: 2px 10px;
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .fee-row small {
    color: var(--_muted);
    display: block;
    font-size: 0.75em;
  }
  .fee-sum {
    border-top: 1px solid var(--_line, rgba(128, 128, 128, 0.25));
    font-size: 0.9em;
    margin-top: 8px;
    padding-top: 8px;
  }
  .fee b,
  .fee-sum span:nth-child(even) {
    text-align: right;
    white-space: nowrap;
  }
  /* options.show_day_values: tiles of today's values */
  .today-values {
    border-top: 1px solid var(--_line, rgba(128, 128, 128, 0.25));
    margin: 8px 16px 0;
    padding-top: 10px;
  }
  .day-title {
    color: var(--_muted);
    font-size: 0.8em;
    margin-bottom: 6px;
  }
  .day-tiles {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  }
  .day-tile {
    background: color-mix(in srgb, var(--_text, currentColor) 7%, transparent);
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
  }
  .day-name {
    font-size: 0.75em;
  }
  .day-value {
    font-weight: 500;
  }
  /* note under a source: the forecast of a battery, the split of the solar power */
  /* options.show_battery_bar: the charge, with the unused zones below the discharge limit and above the charge limit hatched */
  .soc-bar {
    background: color-mix(in srgb, var(--_text) 14%, transparent);
    border-radius: 3px;
    display: inline-block;
    height: 6px;
    margin-right: 5px;
    overflow: hidden;
    position: relative;
    vertical-align: middle;
    width: 44px;
  }
  .soc-bar .fill {
    background: #f06292;
    bottom: 0;
    left: 0;
    position: absolute;
    top: 0;
    width: var(--soc);
  }
  .soc-bar .zone {
    background: repeating-linear-gradient(45deg, color-mix(in srgb, var(--_text) 55%, transparent) 0 1px, transparent 1px 3px);
    bottom: 0;
    position: absolute;
    top: 0;
  }
  .soc-bar .zone.low {
    left: 0;
    width: var(--res);
  }
  .soc-bar .zone.high {
    left: var(--max);
    right: 0;
  }
  .second.note.split {
    align-items: center;
    display: inline-flex;
    gap: 3px;
  }
  .second.note .part {
    align-items: center;
    display: inline-flex;
    gap: 0;
  }
  .second.note ha-icon {
    --mdc-icon-size: 11px;
  }
  /* a little closer to the value, so that the lines below do not touch the note */
  .second.note {
    margin-top: -3px;
  }
  /* narrow card: a smaller bar and note, so neighbouring notes do not touch */
  ha-card.narrow .soc-bar {
    margin-right: 3px;
    width: 26px;
  }
  ha-card.narrow .second.note {
    font-size: 0.72em;
  }
  /* four sources on a narrow card: very little room each, the note never runs into the neighbour */
  .node.tight .second.note {
    font-size: 0.66em;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .node.tight .soc-bar {
    margin-right: 2px;
    width: 16px;
  }
  ha-card.narrow .second.note.split {
    gap: 2px;
  }
  .pill .second {
    display: block;
    font-weight: 400;
    margin-top: 2px;
    text-align: center;
  }
  /* the home has no room below its circle: its second value sits to the right of it */
  .home-second {
    font-weight: 400;
    left: calc(100% + 8px);
    position: absolute;
    text-align: left;
    top: 50%;
    transform: translateY(-50%);
  }
  /* the toggle of a consumer with a switch (switch_entity): one more column at the end of the list */
  .list.switches {
    grid-template-columns: minmax(0, max-content) minmax(48px, 1fr) max-content 40px;
  }
  .list.switches.second {
    grid-template-columns: minmax(0, max-content) minmax(48px, 1fr) max-content max-content 40px;
  }
  .switch {
    background: color-mix(in srgb, var(--_muted) 45%, transparent);
    border-radius: 999px;
    box-sizing: border-box;
    cursor: pointer;
    height: 18px;
    justify-self: end;
    position: relative;
    width: 44px;
  }
  .switch i {
    background: var(--_text);
    border-radius: 50%;
    height: 14px;
    left: 2px;
    position: absolute;
    top: 2px;
    transition: left 0.15s;
    width: 14px;
  }
  .switch.on {
    background: var(--_accent);
  }
  .switch.on i {
    left: 18px;
  }
  .switch.off {
    cursor: default;
    opacity: 0.4;
  }
  .list.second {
    grid-template-columns: minmax(0, max-content) minmax(48px, 1fr) max-content max-content;
  }
  .row .val2 {
    color: var(--_muted);
    font-size: 0.8em;
    text-align: right;
    white-space: nowrap;
  }
  .warn {
    opacity: 0.5;
  }
  .detail {
    border-top: 1px solid var(--_line);
    margin-top: 20px;
    padding-top: 16px;
    container: detail / inline-size;
  }
  /* One grid for the whole list so name, bar and value columns line up across rows. */
  .list {
    display: grid;
    grid-template-columns: minmax(0, max-content) minmax(48px, 1fr) max-content;
    column-gap: 12px;
  }
  .detail-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
  }
  .detail-head .muted {
    color: var(--_muted);
  }
  .row {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: center;
    padding: 8px 0;
    cursor: pointer;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    width: 100%;
    text-align: left;
  }
  .row .name {
    min-width: 0;
    /* long names must not squeeze the bar away; the bar takes all remaining width */
    max-width: 50cqw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row .name small {
    display: block;
    white-space: nowrap;
    color: var(--_muted);
    font-family: monospace;
    font-size: 0.75em;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bar {
    /* each reached threshold range adds 1px, a cue besides the color */
    height: var(--bar-h, calc(3px + var(--level, 0) * 1px));
    border-radius: 2px;
    background: var(--_line);
  }
  .bar > div {
    height: 100%;
    border-radius: 2px;
    background: var(--_bar);
  }
  .row .val {
    text-align: right;
    font-weight: 600;
    white-space: nowrap;
  }
  /* Too narrow for a useful bar: drop it so name and value stay readable. */
  @container detail (max-width: 320px) {
    .list {
      grid-template-columns: minmax(0, 1fr) max-content;
    }
    .list.second {
      grid-template-columns: minmax(0, 1fr) max-content max-content;
    }
    .list.switches {
      grid-template-columns: minmax(0, 1fr) max-content 40px;
    }
    .list.switches.second {
      grid-template-columns: minmax(0, 1fr) max-content max-content 40px;
    }
    .bar,
    .spacer {
      display: none;
    }
  }
  .empty,
  .error {
    color: var(--_muted);
    padding: 12px 0;
  }
  .error {
    color: var(--error-color, #db4437);
  }
`;
