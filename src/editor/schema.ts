import { THRESHOLD_LEVELS } from "../model/thresholds";
import type { EditorKey, Tr } from "../localize/editor";
import { DEFAULT_COLS, DEFAULT_ROWS } from "../model/house";

/**
 * Declarative description of every editor field. Each field maps 1:1 to a config path,
 * so the form data is simply { [path]: value } and no per-field mapping code is needed.
 */
export interface Field {
  /** dotted path relative to the edited object, e.g. "options.unit" */
  path: string;
  selector: Record<string, unknown>;
  label: EditorKey;
  /** translated options of a select selector, added to `selector.select.options` */
  options?: Array<{ value: string; label: EditorKey }>;
  required?: boolean;
  /** value shown (and behavior applied) while the option is unset in the config */
  default?: unknown;
  /** show only when the edited object matches */
  when?: (obj: any) => boolean;
  /** rendered as color picker + hex field instead of a selector */
  kind?: "color";
  /** sensor kind validated against the live HA state */
  check?: "power" | "battery" | "energy" | "price";
  /** the value is a list (the config path is written with "[]" in coveredPaths) */
  multi?: boolean;
  /** help text under the field, for paths that exist in several places (else see HELP) */
  help?: EditorKey;
}

/** Help texts under the fields whose path is the same nowhere else; shown by ha-form under the field. */
export const HELP: Record<string, EditorKey> = {
  "options.storage_id": "help_storage_id",
  "options.mode": "help_mode",
  "options.view": "help_view",
  "options.views": "help_views",
  "options.secondary_value": "help_secondary_value",
  "options.price": "help_price",
  "options.price_entity": "help_price_entity",
  "options.feed_in_price": "help_feed_in_price",
  "options.feed_in_price_entity": "help_feed_in_price",
  "options.show_base_load": "help_show_base_load",
  "options.standby_watts": "help_standby_watts",
  "options.compact": "help_compact",
  "options.show_source_mix": "help_show_source_mix",
  "options.home_color_by_source": "help_home_color_by_source",
  "options.show_battery_forecast": "help_show_battery_forecast",
  "options.show_solar_split": "help_show_solar_split",
  "options.lines_by_source": "help_lines_by_source",
  "options.show_surplus": "help_show_surplus",
  "options.surplus_min_w": "help_surplus_min_w",
  "options.show_day_values": "help_show_day_values",
  "options.show_day_title": "help_show_day_title",
  "options.surplus_devices": "help_surplus_devices",
  "options.show_savings": "help_show_savings",
  "options.show_hints": "help_show_hints",
  "options.year_budget_kwh": "help_year_budget_kwh",
  "options.billing_start_day": "help_billing_start_day",
  "options.billing_contract_start_month": "help_billing_contract_start_month",
  "options.base_fee.amount": "help_base_fee",
  "options.sort_by_cost": "help_sort_by_cost",
  "options.compare_last_year": "help_compare_last_year",
  surplus_w: "help_surplus_w",
  minus_entities: "help_minus_entities",
  minus_energy_entities: "help_minus_energy_entities",
  capacity_kwh: "help_capacity_kwh",
  price: "help_source_price",
  price_entity: "help_source_price_entity",
  reserve_percent: "help_reserve_percent",
  max_percent: "help_max_percent",
  "options.show_battery_bar": "help_show_battery_bar",
  "options.show_origin": "help_show_origin",
  "options.show_pv_forecast": "help_show_pv_forecast",
  switch_entity: "help_switch_entity",
  tap_action: "help_tap_action",
  hold_action: "help_hold_action",
  double_tap_action: "help_double_tap_action",
};

const power = { entity: { domain: "sensor", device_class: "power" } };
const energy = { entity: { domain: "sensor", device_class: "energy" } };
const text = { text: {} };
const icon = { icon: {} };
export const COLOR_KEYS = ["accent", "flow", "inactive", "bar", "background", "text"];

/** Individual colors are editable with the "custom" preset, or when the YAML already sets some. */
const customColors = (cfg: any): boolean =>
  cfg?.colors?.preset === "custom" || COLOR_KEYS.some((k) => !!cfg?.colors?.[k]);

const color = (path: string, label: EditorKey): Field => ({
  path,
  selector: text,
  label,
  kind: "color",
  when: path.startsWith("colors.") ? customColors : undefined,
});

/** Quick choices for the color rows; "" means: use the Home Assistant theme. */
export const PALETTE: Array<{ value: string; label: EditorKey }> = [
  { value: "", label: "color_theme" },
  { value: "var(--primary-color)", label: "palette_primary" },
  { value: "var(--accent-color)", label: "palette_accent" },
  { value: "#9184d9", label: "palette_violet" },
  { value: "#b5abfc", label: "palette_light_violet" },
  { value: "#f2c94c", label: "palette_yellow" },
  { value: "#4caf50", label: "palette_green" },
  { value: "#03a9f4", label: "palette_blue" },
  { value: "#f44336", label: "palette_red" },
  { value: "#ff9800", label: "palette_orange" },
  { value: "#9e9e9e", label: "palette_gray" },
];
const opts = (values: string[]) => ({ select: { mode: "box", options: values.map((v) => ({ value: v, label: v })) } });

export const GENERAL: Field[] = [
  { path: "title", selector: text, label: "field_title" },
  { path: "options.unit", selector: opts(["W", "kW", "auto"]), label: "field_unit", default: "W" },
  { path: "options.decimals", selector: { number: { min: 0, max: 4, mode: "box" } }, label: "field_decimals" },
  { path: "options.animation", selector: { boolean: {} }, label: "field_animation", default: true },
  { path: "options.show_self_consumption", selector: { boolean: {} }, label: "field_show_self_consumption", default: true },
  { path: "options.compact", selector: { boolean: {} }, label: "field_compact", default: false },
  { path: "options.show_source_mix", selector: { boolean: {} }, label: "field_show_source_mix", default: false },
  { path: "options.home_color_by_source", selector: { boolean: {} }, label: "field_home_color_by_source", default: false },
  { path: "options.show_battery_forecast", selector: { boolean: {} }, label: "field_show_battery_forecast", default: false },
  { path: "options.show_solar_split", selector: { boolean: {} }, label: "field_show_solar_split", default: false },
  { path: "options.show_battery_bar", selector: { boolean: {} }, label: "field_show_battery_bar", default: false },
  { path: "options.show_origin", selector: { boolean: {} }, label: "field_show_origin", default: false },
  { path: "options.show_pv_forecast", selector: { boolean: {} }, label: "field_show_pv_forecast", default: false },
  { path: "options.lines_by_source", selector: { boolean: {} }, label: "field_lines_by_source", default: false },
  { path: "options.show_surplus", selector: { boolean: {} }, label: "field_show_surplus", default: false },
  { path: "options.surplus_min_w", selector: { number: { min: 1, step: 50, mode: "box", unit_of_measurement: "W" } }, label: "field_surplus_min_w", when: (cfg: any) => !!cfg?.options?.show_surplus },
  { path: "options.show_day_values", selector: { boolean: {} }, label: "field_show_day_values", default: false },
  { path: "options.surplus_devices", selector: { boolean: {} }, label: "field_surplus_devices", default: false, when: (c: any) => !!c?.options?.show_surplus },
  { path: "options.compare_last_year", selector: { boolean: {} }, label: "field_compare_last_year", default: false },
  { path: "options.year_budget_kwh", selector: { number: { min: 1, step: 100, mode: "box", unit_of_measurement: "kWh" } }, label: "field_year_budget_kwh", when: (cfg: any) => hasEnergySensor(cfg) },
  { path: "options.billing_start_day", selector: { number: { min: 1, max: 28, step: 1, mode: "box" } }, label: "field_billing_start_day", when: (cfg: any) => hasEnergySensor(cfg) },
  { path: "options.billing_contract_start_month", selector: { number: { min: 1, max: 12, step: 1, mode: "box" } }, label: "field_billing_contract_start_month", when: (cfg: any) => hasEnergySensor(cfg) && cfg?.options?.billing_start_day !== undefined },
  { path: "options.base_fee.amount", selector: { number: { min: 0, step: 0.01, mode: "box" } }, label: "field_base_fee_amount", when: (cfg: any) => hasEnergySensor(cfg) },
  {
    path: "options.base_fee.interval",
    selector: { select: { mode: "dropdown" } },
    options: [
      { value: "day", label: "fee_day" },
      { value: "month", label: "fee_month" },
      { value: "year", label: "fee_year" },
    ],
    label: "field_base_fee_interval",
    default: "month",
    when: (cfg: any) => hasEnergySensor(cfg) && cfg?.options?.base_fee?.amount !== undefined,
  },
  { path: "options.sort_by_cost", selector: { boolean: {} }, label: "field_sort_by_cost", default: false, when: (cfg: any) => cfg?.options?.secondary_value === "cost" },
  { path: "options.show_hints", selector: { boolean: {} }, label: "field_show_hints", default: false },
  { path: "options.show_savings", selector: { boolean: {} }, label: "field_show_savings", default: false },
  { path: "options.show_day_title", selector: { boolean: {} }, label: "field_show_day_title", default: true },
  { path: "options.show_consumers", selector: { boolean: {} }, label: "field_show_consumers", default: true },
  {
    path: "options.only_active_consumers",
    selector: { boolean: {} },
    label: "field_only_active_consumers",
    default: false,
    when: (cfg: any) => cfg?.options?.show_consumers !== false,
  },
  { path: "options.show_entity_ids", selector: { boolean: {} }, label: "field_show_entity_ids", default: true, when: (cfg: any) => cfg?.options?.show_consumers !== false },
  { path: "options.show_base_load", selector: { boolean: {} }, label: "field_show_base_load", default: false },
  { path: "options.standby_watts", selector: { number: { min: 1, step: 1, mode: "box", unit_of_measurement: "W" } }, label: "field_standby_watts" },
  { path: "options.show_unassigned", selector: { boolean: {} }, label: "field_show_unassigned", default: true, when: (cfg: any) => cfg?.options?.show_consumers !== false },
  { path: "options.remember_selection", selector: { boolean: {} }, label: "field_remember_selection", default: true },
  {
    path: "options.storage_id",
    selector: text,
    label: "field_storage_id",
    when: (cfg: any) => cfg?.options?.remember_selection !== false,
  },
  { path: "options.wrap_rooms", selector: { boolean: {} }, label: "field_wrap_rooms", default: false },
  { path: "options.focus_selected", selector: { boolean: {} }, label: "field_focus_selected", default: false },
];

/** Energy mode: only offered once an element has an energy sensor. */
export const hasEnergySensor = (cfg: any): boolean => {
  const rooms = [...(cfg?.rooms ?? []), ...(cfg?.floors ?? []).flatMap((f: any) => f?.rooms ?? [])];
  return (
    !!cfg?.home?.total_energy_entity ||
    (cfg?.sources ?? []).some((s: any) => !!s?.energy_entity) ||
    (cfg?.floors ?? []).some((f: any) => !!f?.energy_entity) ||
    (cfg?.consumers ?? []).some((c: any) => !!c?.energy_entity) ||
    rooms.some((r: any) => !!r?.energy_entity || (r?.consumers ?? []).some((c: any) => !!c?.energy_entity))
  );
};

export const ENERGY_MODE: Field[] = [
  {
    path: "options.mode",
    selector: { select: { mode: "dropdown" } },
    options: [
      { value: "power", label: "mode_power" },
      { value: "energy", label: "mode_energy" },
    ],
    label: "field_mode",
    default: "power",
    when: hasEnergySensor,
  },
  {
    path: "options.energy_periods",
    selector: { select: { multiple: true, mode: "list" } },
    options: [
      { value: "today", label: "period_today" },
      { value: "week", label: "period_week" },
      { value: "month", label: "period_month" },
      { value: "billing", label: "period_billing" },
    ],
    label: "field_energy_periods",
    default: ["today", "week", "month"],
    multi: true,
    when: hasEnergySensor,
  },
  {
    path: "options.view",
    selector: { select: { mode: "dropdown" } },
    options: [
      { value: "tree", label: "view_tree" },
      { value: "sankey", label: "view_sankey" },
      { value: "timeline", label: "view_timeline" },
    ],
    label: "field_view",
    default: "tree",
  },
  {
    path: "options.views",
    selector: { select: { multiple: true, mode: "list" } },
    options: [
      { value: "tree", label: "view_tree" },
      { value: "sankey", label: "view_sankey" },
      { value: "timeline", label: "view_timeline" },
    ],
    label: "field_views",
    default: ["tree"],
    multi: true,
  },
  {
    path: "options.secondary_value",
    selector: { select: { mode: "dropdown" } },
    options: [
      { value: "none", label: "second_none" },
      { value: "auto", label: "second_auto" },
      { value: "today", label: "second_today" },
      { value: "power", label: "second_power" },
      { value: "cost", label: "second_cost" },
    ],
    label: "field_secondary_value",
    default: "none",
    when: hasEnergySensor,
  },
  // costs: a fixed price or a price sensor, the same for the compensation of the feed-in
  {
    path: "options.price",
    selector: { number: { min: 0, step: 0.001, mode: "box", unit_of_measurement: "/kWh" } },
    label: "field_price",
    when: (cfg: any) => hasEnergySensor(cfg) && !cfg?.options?.price_entity,
  },
  {
    path: "options.price_entity",
    selector: { entity: { domain: "sensor" } },
    label: "field_price_entity",
    check: "price",
    when: (cfg: any) => hasEnergySensor(cfg) && cfg?.options?.price === undefined,
  },
  {
    path: "options.feed_in_price",
    selector: { number: { min: 0, step: 0.001, mode: "box", unit_of_measurement: "/kWh" } },
    label: "field_feed_in_price",
    when: (cfg: any) => hasEnergySensor(cfg) && !cfg?.options?.feed_in_price_entity,
  },
  {
    path: "options.feed_in_price_entity",
    selector: { entity: { domain: "sensor" } },
    label: "field_feed_in_price_entity",
    check: "price",
    when: (cfg: any) => hasEnergySensor(cfg) && cfg?.options?.feed_in_price === undefined,
  },
  {
    path: "options.currency",
    selector: { text: {} },
    label: "field_currency",
    when: (cfg: any) => hasEnergySensor(cfg) && (cfg?.options?.price !== undefined || !!cfg?.options?.price_entity),
  },
];

/** Fields of the heatmap card (`custom:detailed-energy-heatmap-card`): its own editor, the same field machinery. */
export const HEATMAP: Field[] = [
  { path: "entity", selector: energy, label: "field_heat_entity", required: true, check: "energy", help: "help_heat_entity" },
  { path: "days", selector: { number: { min: 7, max: 28, step: 1, mode: "box", unit_of_measurement: "d" } }, label: "field_days", default: 7 },
  { path: "title", selector: text, label: "field_title" },
  { path: "price", selector: { number: { min: 0, step: 0.001, mode: "box", unit_of_measurement: "/kWh" } }, label: "field_price", help: "help_price", when: (cfg: any) => !cfg?.price_entity },
  { path: "price_entity", selector: { entity: { domain: "sensor" } }, label: "field_price_entity", check: "price", help: "help_price_entity", when: (cfg: any) => cfg?.price === undefined },
  { path: "currency", selector: { text: {} }, label: "field_currency", when: (cfg: any) => cfg?.price !== undefined || !!cfg?.price_entity },
];

/** Smallest and largest grid of the 3D card in cells. */
export const GRID_LIMITS = { cols: [4, 24], rows: [2, 12] } as const;

/**
 * Fields of the 3D card (`custom:detailed-energy-3d-card`) beyond those of the energy card: the grid of the house
 * (`house.cols`, `house.rows`) and the position of a room on it (`layout.x|y|w|h`, edited on the room object).
 * The ranges of the room fields depend on the grid, so they are built for it; `HOUSE` is the default grid.
 */
export const houseFields = (cols = DEFAULT_COLS, rows = DEFAULT_ROWS): Field[] => {
  const cells = (min: number, max: number) => ({ number: { min, max, step: 1, mode: "box" } });
  return [
    { path: "house.cols", selector: cells(GRID_LIMITS.cols[0], GRID_LIMITS.cols[1]), label: "house_ed_cols", default: DEFAULT_COLS },
    { path: "house.rows", selector: cells(GRID_LIMITS.rows[0], GRID_LIMITS.rows[1]), label: "house_ed_rows", default: DEFAULT_ROWS },
    { path: "layout.x", selector: cells(0, cols - 1), label: "house_ed_x", required: true },
    { path: "layout.y", selector: cells(0, rows - 1), label: "house_ed_y", required: true },
    { path: "layout.w", selector: cells(1, cols), label: "house_ed_w", required: true },
    { path: "layout.h", selector: cells(1, rows), label: "house_ed_h", required: true },
  ];
};
export const HOUSE: Field[] = houseFields();

/** The costs need an energy counter on the grid: without one the editor says so. */
export const costsNeedGridCounter = (cfg: any): boolean =>
  (cfg?.options?.price !== undefined || !!cfg?.options?.price_entity) &&
  !(cfg?.sources ?? []).some((s: any) => s?.type === "grid" && s?.energy_entity);

export const COLORS: Field[] = [
  { path: "colors.preset", selector: opts(["theme", "nocturne", "custom"]), label: "field_color_preset", default: "theme" },
  color("colors.accent", "field_color_accent"),
  color("colors.flow", "field_color_flow"),
  color("colors.inactive", "field_color_inactive"),
  color("colors.bar", "field_color_bar"),
  color("colors.background", "field_color_background"),
  color("colors.text", "field_color_text"),
];

/** One color range: from `from` watts upwards lines and bars use `color`. */
export const THRESHOLD: Field[] = [
  { path: "from", selector: { number: { min: 0, mode: "box", unit_of_measurement: "W" } }, label: "field_thr_from", required: true },
  color("color", "field_color"),
  {
    path: "width",
    selector: { number: { min: 0.5, max: 12, step: 0.5, mode: "box", unit_of_measurement: "px" } },
    label: "field_thr_width",
  },
];

/** The three actions of an element, edited with the action selector of Home Assistant (the value is the whole action). */
export const ACTION_PATHS = ["tap_action", "hold_action", "double_tap_action"] as const;
const actionFields: Field[] = [
  { path: "tap_action", selector: { ui_action: {} }, label: "field_tap_action" },
  { path: "hold_action", selector: { ui_action: {} }, label: "field_hold_action" },
  { path: "double_tap_action", selector: { ui_action: {} }, label: "field_double_tap_action" },
];

export const HOME: Field[] = [
  { path: "home.total_entity", selector: power, label: "field_total_entity", check: "power" },
  { path: "home.total_energy_entity", selector: energy, label: "field_total_energy_entity", check: "energy" },
];

export const SOURCE: Field[] = [
  { path: "entity", selector: power, label: "field_sensor", required: true, check: "power" },
  { path: "energy_entity", selector: energy, label: "field_energy_entity", check: "energy" },
  {
    path: "energy_entity_return",
    selector: energy,
    label: "field_energy_return",
    check: "energy",
    // the other direction exists for the grid (feed-in), a battery (charged) and a generic source, not for solar
    when: (s) => s?.type !== "solar",
  },
  { path: "type", selector: opts(["solar", "battery", "grid", "generic"]), label: "field_type" },
  { path: "name", selector: text, label: "field_name" },
  { path: "icon", selector: icon, label: "field_icon" },
  color("color", "field_color"),
  {
    path: "soc_entity",
    selector: { entity: { domain: "sensor" } },
    label: "field_soc",
    check: "battery",
    when: (s) => s?.type === "battery",
  },
  {
    path: "price",
    selector: { number: { min: 0, step: 0.001, mode: "box", unit_of_measurement: "/kWh" } },
    label: "field_source_price",
    when: (s) => s?.type === "grid" && !s?.price_entity,
  },
  {
    path: "price_entity",
    selector: { entity: { domain: "sensor" } },
    label: "field_source_price_entity",
    check: "price",
    when: (s) => s?.type === "grid" && s?.price === undefined,
  },
  {
    path: "capacity_kwh",
    selector: { number: { min: 0.1, step: 0.1, mode: "box", unit_of_measurement: "kWh" } },
    label: "field_capacity_kwh",
    when: (s) => s?.type === "battery",
  },
  {
    path: "reserve_percent",
    selector: { number: { min: 0, max: 99, step: 1, mode: "box", unit_of_measurement: "%" } },
    label: "field_reserve_percent",
    when: (s) => s?.type === "battery",
  },
  {
    path: "max_percent",
    selector: { number: { min: 1, max: 100, step: 1, mode: "box", unit_of_measurement: "%" } },
    label: "field_max_percent",
    when: (s) => s?.type === "battery",
  },
  { path: "invert", selector: { boolean: {} }, label: "field_invert" },
  ...actionFields,
];

export interface Choice {
  value: string;
  label: string;
}
const dropdown = (choices: Choice[]) => ({ select: { mode: "dropdown", options: choices } });

/** Own meters of a floor or a room (optional): sensors not yet assigned elsewhere. */
const meterFields = (exclude: string[]): Field[] => [
  { path: "entity", selector: { entity: { ...power.entity, exclude_entities: exclude } }, label: "field_meter_power", check: "power", help: "help_meter" },
  { path: "energy_entity", selector: { entity: { ...energy.entity, exclude_entities: exclude } }, label: "field_meter_energy", check: "energy" },
];

/** Floors are picked from the Home Assistant floor registry; a custom floor (an id that is no floor) gets a name and an icon instead. */
export const floorFields = (choices: Choice[] = [], exclude: string[] = [], custom = false): Field[] => [
  ...(custom
    ? ([{ path: "name", selector: text, label: "field_floor_name", required: true }, { path: "icon", selector: icon, label: "field_icon" }] as Field[])
    : ([{ path: "floor_id", selector: dropdown(choices), label: "field_floor", required: true }] as Field[])),
  ...meterFields(exclude),
  color("color", "field_color"),
  ...actionFields,
];

/** Rooms are picked from the Home Assistant area registry; a custom room (an id that is no area) gets a name and an icon instead. */
export const roomFields = (choices: Choice[] = [], exclude: string[] = [], custom = false): Field[] => [
  ...(custom
    ? ([{ path: "name", selector: text, label: "field_room_name", required: true }, { path: "icon", selector: icon, label: "field_icon" }] as Field[])
    : ([{ path: "area_id", selector: dropdown(choices), label: "field_area", required: true }] as Field[])),
  ...meterFields(exclude),
  color("color", "field_color"),
  ...actionFields,
];

/** Consumer sensors: power and energy sensors that are not yet assigned to another consumer. */
export const consumerFields = (exclude: string[] = [], direct = false): Field[] => [
  { path: "name", selector: text, label: "field_name_optional" },
  // only a consumer directly under the home is a node of its own with an icon
  ...(direct ? ([{ path: "icon", selector: icon, label: "field_icon" }] as Field[]) : []),
  {
    path: "entity",
    selector: { entity: { domain: "sensor", device_class: "power", exclude_entities: exclude } },
    label: "field_sensor_optional",
    check: "power",
    help: "help_consumer_power",
  },
  {
    path: "energy_entity",
    selector: { entity: { ...energy.entity, exclude_entities: exclude } },
    label: "field_energy_entity",
    check: "energy",
    help: "help_consumer_energy",
  },
  { path: "switch_entity", selector: { entity: { domain: ["switch", "input_boolean", "light", "fan"] } }, label: "field_switch_entity" },
  { path: "confirm_switch", selector: { boolean: {} }, label: "field_confirm_switch", default: false, when: (c: any) => !!c?.switch_entity },
  { path: "surplus_w", selector: { number: { min: 1, step: 10, mode: "box", unit_of_measurement: "W" } }, label: "field_surplus_w" },
  { path: "minus_entities", selector: { entity: { multiple: true } }, label: "field_minus_entities", multi: true },
  { path: "minus_energy_entities", selector: { entity: { multiple: true } }, label: "field_minus_energy_entities", multi: true },
  ...actionFields,
];

export const CONSUMER: Field[] = consumerFields();

/** Fields the editor puts into collapsible sections instead of showing them directly. */
export const CONSUMER_SENSORS = ["entity", "energy_entity"];
export const CONSUMER_SWITCH = ["switch_entity", "confirm_switch"];
export const METER_PATHS = ["entity", "energy_entity"];

/** Builds the ha-form schema for the fields visible for `obj`. */
export function toSchema(fields: Field[], obj: unknown, tr: Tr) {
  return fields
    .filter((f) => !f.when || f.when(obj))
    .map((f) => ({ name: f.path, selector: withOptions(f, tr), required: f.required }));
}

/** Adds the translated `options` of a field to its select selector. */
function withOptions(f: Field, tr: Tr): Record<string, unknown> {
  if (!f.options) return f.selector;
  const select = f.selector.select as Record<string, unknown>;
  return { ...f.selector, select: { ...select, options: f.options.map((o) => ({ ...o, label: tr(o.label) })) } };
}

/** The help text of a field for ha-form's computeHelper, undefined for fields without one. */
export function helperFor(fields: Field[], name: string, tr: Tr): string | undefined {
  const field = fields.find((f) => f.path === name);
  const key = field?.help ?? (field ? HELP[field.path] : undefined);
  return key ? tr(key) : undefined;
}

/** Translates a field-path -> label lookup for ha-form's computeLabel. */
export function labelFor(fields: Field[], name: string, tr: Tr): string {
  const field = fields.find((f) => f.path === name);
  return field ? tr(field.label) : name;
}

/**
 * Config keys the editor can edit, in the same notation as configPaths() below.
 * Used by the tests to prove that every config option has an editor field.
 */
export function coveredPaths(): string[] {
  const prefix = (p: string, fields: Field[]) => fields.map((f) => `${p}${f.path}${f.multi ? "[]" : ""}`);
  return [
    ...prefix("", GENERAL),
    ...ENERGY_MODE.map((f) => `${f.path}${f.multi ? "[]" : ""}`),
    ...prefix("", COLORS),
    ...prefix("", HOME),
    ...prefix("colors.thresholds[].", THRESHOLD),
    ...THRESHOLD_LEVELS.flatMap((l) => prefix(`colors.level_thresholds.${l}[].`, THRESHOLD)),
    ...prefix("sources[].", SOURCE),
    ...prefix("sources[].thresholds[].", THRESHOLD),
    ...prefix("floors[].thresholds[].", THRESHOLD),
    ...prefix("floors[].rooms[].thresholds[].", THRESHOLD),
    ...prefix("floors[].rooms[].consumers[].thresholds[].", THRESHOLD),
    ...prefix("rooms[].thresholds[].", THRESHOLD),
    ...prefix("rooms[].consumers[].thresholds[].", THRESHOLD),
    ...prefix("consumers[].thresholds[].", THRESHOLD),
    ...prefix("consumers[].", consumerFields([], true)),
    ...prefix("floors[].", floorFields()),
    ...prefix("floors[].rooms[].", roomFields()),
    ...prefix("floors[].rooms[].consumers[].", CONSUMER),
    ...prefix("rooms[].", roomFields()),
    ...prefix("rooms[].consumers[].", CONSUMER),
  ];
}

/** Flattens a config object into leaf paths, arrays written as "[]". */
export function configPaths(value: unknown, path = ""): string[] {
  // an action is edited as a whole by the action selector
  if (ACTION_PATHS.some((a) => path === a || path.endsWith(`.${a}`))) return [path];
  if (Array.isArray(value)) return [...new Set(value.flatMap((v) => configPaths(v, `${path}[]`)))];
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([k, v]) => configPaths(v, path ? `${path}.${k}` : k));
  }
  return [path];
}
