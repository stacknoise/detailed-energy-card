import { LitElement, html, nothing, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { styleMap } from "lit/directives/style-map.js";
import { cardStyles, colorVars } from "./styles/theme";
import { collectEnergyIds, collectEntityIds, hasEnergy, hasPrice, validateConfig, type EnergyCardConfig } from "./model/config";
import { runAction, type ActionConfig, type ActionDeps, type NodeActions } from "./model/actions";
import { periodLabel } from "./model/browse";
import { BASE_LOAD_NIGHTS, STANDBY_HOURS, baseLoad, homePowerIds, homePowerRows, runsContinuously } from "./model/standby";
import { computeCosts, type CostResult, type PriceInput } from "./model/costs";
import { energyReader, firstWeekdayIndex, loadStatSeries, localDate, localMidnight, localTime, offeredPeriods, periodRange, statPeriodFor, type EnergyPeriod } from "./model/energy";
import { EnergyStore, type EnergyQuery } from "./model/energy-store";
import { computeModel, listRemainder, listedConsumers, nodeKey, nodeValues, type ConsumerNode, type EnergyModel, type Remainder, type RoomNode } from "./model/compute";
import { formatEnergy, formatPower, type StateLike } from "./model/units";
import { powerReader, socReader } from "./model/readers";
import { SOURCE_COLORS, batteryForecast, dominantSource, solarSplit, sourceMix, type MixSegment } from "./model/mix";
import { FORECAST_REFRESH_MS, forecastBars, parseSolarForecast } from "./model/forecast";
import { ORIGIN_KINDS, computeOrigin, originKinds, BEST_HOURS, type OriginResult, type OriginKind } from "./model/origin";
import { budgetStatus, yearPace } from "./model/budget";
import { baseFee, contractYear, contractYearStart, type BaseFee } from "./model/billing";
import { plausibilityHints } from "./model/hints";
import { SURPLUS_DEFAULT_W, dayTiles, surplusDevices, surplusOf, type DayTile, type Surplus } from "./model/day";
import { elementThresholds, isIdle, resolveThresholds, thresholdColor, thresholdLevel, thresholdWidth } from "./model/thresholds";
import { localize, sourceNames, type Key } from "./localize";
import { buildStubConfig, type StubHass } from "./model/stub-config";
import "./editor/card-editor";
import "./heatmap-card";
import "./house-card";
import { defineOnce, logBannerOnce, registerCardOnce, type BannerTarget } from "./register";
import { RegistrySource, resolveNames, type AreaEntry, type FloorEntry } from "./model/registry";
import { Gesture } from "./view/gesture";
import { MAX_LEVEL, TreeView, equalizePills, type ActionBinding, type ResolvedSelection, type SourceNote, type TreeContext } from "./view/tree";
import { SankeyView, type SankeyContext } from "./view/sankey";
import { buildSankey, type SankeyGraphNode } from "./model/sankey";
import { renderTimeline, type TimelineContext, type TimelineKpi, type TimelineStack } from "./view/timeline";
import {
  bucketStarts,
  bucketUnitFor,
  compareWithPrevious,
  comparisonDayBack,
  peakIndex,
  periodBounds,
  treeSeries,
  type TimelineSeries,
} from "./model/timeline";
import { AVAILABLE_VIEWS, VIEW_ICONS, offeredViews, parseShown, type ViewId } from "./view/views";
import { parseSelection, removeLegacyKeysOnce, selectionKey, type Selection } from "./model/selection";
interface Hass {
  language?: string;
  locale?: { language?: string; first_weekday?: string };
  config?: { location_name?: string; time_zone?: string; currency?: string };
  areas?: Record<string, AreaEntry | undefined>;
  floors?: Record<string, FloorEntry | undefined>;
  callWS<T>(msg: Record<string, unknown>): Promise<T>;
  callService?(domain: string, service: string, data?: Record<string, unknown>, target?: Record<string, unknown>): Promise<unknown>;
  states: Record<string, StateLike | undefined>;
}

export class DetailedEnergyCard extends LitElement {
  static styles = cardStyles;

  @state() private _config?: EnergyCardConfig;
  @state() private _error?: string;
  @state() private _width = 0;
  @state() private _sel: Selection = {};
  /** "power": the power now; "energy": the energy of a period (needs energy sensors) */
  @state() private _mode: "power" | "energy" = "power";
  @state() private _period: EnergyPeriod = "today";
  /** periods back from the running one (0, -1 = the one before, ...); only in the energy mode, not remembered */
  @state() private _offset = 0;
  /** the view chosen in the view switch */
  @state() private _view: ViewId = "tree";
  /** energy of the shown period, loaded from the statistics and refreshed while the card is visible */
  private _energyStore = new EnergyStore(
    (q, since) => this._loadEnergy(q, since),
    () => {
      this._recompute();
      this.requestUpdate();
    },
    () => !this.classList.contains("offscreen"),
  );

  private _hass?: Hass;
  private _entityIds: string[] = [];
  private _model?: EnergyModel;
  /** second values of the nodes (options.secondary_value), by nodeKey; empty while they are not known */
  private _second = new Map<string, number>();
  /** costs of the shown period (power mode: today), with the amounts of the cost statistics of Home Assistant */
  private _costs?: { result: CostResult; ha?: number; haFeedIn?: number; fee?: BaseFee };
  /** the mix of the sources (options.show_source_mix / home_color_by_source) and the source whose color the home value has */
  private _mix?: MixSegment[];
  private _dominant?: string;
  /** the feed-in while the surplus banner is shown (options.show_surplus), and the tiles of today (options.show_day_values) */
  private _surplus?: Surplus;
  private _day?: DayTile[];
  /** the solar forecast by hour (options.show_pv_forecast), when it was asked for last, and a request on its way */
  private _forecast?: Map<number, number>;
  private _forecastAt = 0;
  private _forecastBusy = false;
  /** where the energy of the nodes comes from (options.show_origin) */
  private _origin?: OriginResult;
  private _ro?: ResizeObserver;
  private _io?: IntersectionObserver;
  private _observed?: Element;
  /** the diagram of floors and rooms */
  private _tree = new TreeView(() => this.requestUpdate());
  private _sankey = new SankeyView(() => this.requestUpdate());
  /** Config with names from the registry; rebuilt only when the config or the registry changes. */
  private _resolved?: { reg: object; cfg: EnergyCardConfig };
  private _registries = new RegistrySource(() => {
    this._recompute();
    this.requestUpdate();
  });

  static getConfigElement(): HTMLElement {
    return document.createElement("detailed-energy-card-editor");
  }

  static getStubConfig(hass?: StubHass): Record<string, unknown> {
    return buildStubConfig(hass);
  }

  setConfig(config: EnergyCardConfig): void {
    try {
      this._config = validateConfig(config);
      this._error = undefined;
      this._entityIds = collectEntityIds(this._config);
      this._thresholds = resolveThresholds(this._config.colors?.thresholds, this._config.colors?.level_thresholds);
      this._resolved = undefined;
      this._gestures.clear();
      this._sel = this._loadSelection();
      this._energyStore.clear();
      this._offset = 0;
      this._loadMode();
      this._ensureEnergy();
    } catch (e) {
      this._error = (e as Error).message;
      this._config = undefined;
    }
    this._recompute();
  }

  set hass(hass: Hass) {
    const old = this._hass;
    this._hass = hass;
    this._registries.ensure(hass);
    // Only re-render when a referenced entity or the floor / area registry changed.
    const registryChanged = !!old && (old.areas !== hass.areas || old.floors !== hass.floors);
    const displayChanged =
      !!old &&
      (old.locale?.language !== hass.locale?.language ||
        old.language !== hass.language ||
        old.config?.location_name !== hass.config?.location_name);
    if (old && !registryChanged && !displayChanged && this._entityIds.every((id) => old.states[id] === hass.states[id])) return;
    this._recompute();
    this.requestUpdate();
    this._ensureEnergy();
  }

  /** options.compact: only the diagram, in smaller circles */
  private get _compact(): boolean {
    return this._config?.options?.compact === true;
  }

  getCardSize(): number {
    return this._compact ? 4 : 8;
  }

  getGridOptions() {
    return this._compact ? { columns: 12, rows: "auto", min_columns: 4 } : { columns: 12, rows: "auto", min_columns: 6 };
  }

  connectedCallback(): void {
    super.connectedCallback();
    this._ro = new ResizeObserver(() => {
      const w = this.renderRoot.querySelector<HTMLElement>(".scroll")?.clientWidth ?? 0;
      if (w && Math.abs(w - this._width) > 1) this._width = w;
    });
    // Pause the line animation while the card is not visible; no re-render needed, only a class on the host.
    if (typeof IntersectionObserver !== "undefined") {
      this._io = new IntersectionObserver((entries) => {
        const last = entries[entries.length - 1];
        if (!last) return;
        this.classList.toggle("offscreen", !last.isIntersecting);
        // the timer chain pauses while the card is hidden: catch up when it is seen again
        if (last.isIntersecting) this._energyStore.refresh();
      });
      this._io.observe(this);
    }
    // re-attached (moved in the edit mode, view change): the refresh stopped when the card was detached
    this._energyStore.refresh();
  }

  disconnectedCallback(): void {
    this._ro?.disconnect();
    this._io?.disconnect();
    this._io = undefined;
    this._tree.stop();
    // an answer that is still on its way is dropped; the last values stay for when the card is back
    this._energyStore.pause();
    this.classList.remove("offscreen");
    this._observed = undefined;
    super.disconnectedCallback();
  }

  protected updated(): void {
    const el = this.renderRoot.querySelector(".scroll");
    if (el && el !== this._observed) {
      this._ro?.disconnect();
      this._ro?.observe(el);
      this._observed = el;
    }
    equalizePills(this.renderRoot);
  }

  // ---------- state ----------

  private _recompute(): void {
    if (!this._config || !this._hass) return;
    const states = this._hass.states;
    const reg = this._registries.get(this._hass);
    let cfg = this._config;
    if (reg) {
      if (this._resolved?.reg !== reg) this._resolved = { reg, cfg: resolveNames(this._config, reg) };
      cfg = this._resolved.cfg;
    }
    const names = sourceNames(this._hass.locale?.language ?? this._hass.language);
    const query = this._energyQuery();
    if (query) {
      // while the first answer is on its way everything counts 0 instead of showing warnings; after an error nothing is known
      const values =
        this._energyStore.values(query) ??
        (this._energyStore.status(query) === "error" ? new Map<string, number>() : new Map(query.ids.map((id) => [id, 0] as const)));
      this._model = computeModel(cfg, energyReader(values), socReader(states), names, true);
    } else {
      this._model = computeModel(cfg, powerReader(states), socReader(states), names);
    }
    const o = this._config.options;
    this._mix = o?.show_source_mix || o?.home_color_by_source || o?.lines_by_source ? sourceMix(this._model) : undefined;
    this._dominant = o?.home_color_by_source && this._mix ? dominantSource(this._mix, this._dominant) : undefined;
    // the second value: the energy of today in the power mode (once it is loaded), the power now in the energy mode
    const kind = this._secondKind();
    const today = kind === "today" ? this._energyStore.values(this._todayQuery()) : undefined;
    this._costs = this._computeCosts();
    this._surplus = this._mode === "power" && o?.show_surplus ? surplusOf(this._model, o.surplus_min_w ?? SURPLUS_DEFAULT_W, !!this._surplus, this._priceNow("price", "price_entity"), this._priceNow("feed_in_price", "feed_in_price_entity")) : undefined;
    this._origin = this._originOn ? this._computeOrigin() : undefined;
    const dayEnergy = this._dayOn ? this._energyStore.values(this._todayQuery()) : undefined;
    this._day = dayEnergy ? dayTiles(computeModel(cfg, energyReader(dayEnergy), socReader(states), names, true)) : undefined;
    this._second =
      kind === "power"
        ? nodeValues(computeModel(cfg, powerReader(states), socReader(states), names))
        : kind === "cost"
          ? (this._costs?.result.nodes ?? new Map())
          : today
            ? nodeValues(computeModel(cfg, energyReader(today), socReader(states), names, true))
            : new Map();
  }

  private get _storageKey(): string {
    return selectionKey(this._config);
  }

  private _loadSelection(): Selection {
    if (this._config?.options?.remember_selection === false) return {};
    try {
      removeLegacyKeysOnce(localStorage);
      return parseSelection(localStorage.getItem(this._storageKey));
    } catch {
      return {};
    }
  }

  private _select(sel: Selection): void {
    this._sel = sel;
    if (this._config?.options?.remember_selection === false) return;
    try {
      localStorage.setItem(this._storageKey, JSON.stringify(sel));
    } catch {
      /* storage may be unavailable */
    }
  }

  /** Applies the stored selection: the largest floor by default (all floors with focus_selected), all of its rooms unless one is chosen. */
  private _resolve(model: EnergyModel): ResolvedSelection {
    // the compact view has no selection: all floors, no room row (without floors the rooms are the row)
    if (this._compact) return { floor: undefined, rooms: model.floors.length ? [] : model.rooms, room: undefined };
    const largest = <T extends { watts: number }>(list: T[]) =>
      list.reduce((best, x, i) => (x.watts > list[best].watts ? i : best), 0);
    let floor: number | undefined;
    let rooms = model.rooms;
    if (model.floors.length) {
      const i = model.floors.findIndex((f) => f.id === this._sel.floor);
      // no single floor selected: all floors count as selected and the room row is hidden;
      // with focus_selected the card starts like this too, so the first level is fully visible
      const byDefault = this._focus ? undefined : largest(model.floors);
      floor = this._sel.floor === null ? undefined : i >= 0 ? i : byDefault;
      rooms = floor === undefined ? [] : model.floors[floor].rooms;
    }
    const r = rooms.findIndex((x) => x.id === this._sel.room);
    const room = r >= 0 ? r : undefined;
    return { floor, rooms, room };
  }

  // ---------- energy mode ----------

  private get _modeKey(): string {
    return `${this._storageKey}:mode`;
  }

  /** Views the view switch offers. */
  private get _views(): ViewId[] {
    const o = this._config?.options;
    return offeredViews(o?.view, o?.views, !!this._config && hasEnergy(this._config), AVAILABLE_VIEWS);
  }

  /** Mode, period and view: the remembered ones, else the configured mode, the first period and the first view offered. */
  private _loadMode(): void {
    const cfg = this._config;
    const periods = offeredPeriods(cfg?.options?.energy_periods, cfg?.options?.billing_start_day !== undefined);
    const views = this._views;
    let mode: "power" | "energy" = cfg?.options?.mode === "energy" ? "energy" : "power";
    let period: EnergyPeriod = periods[0];
    const configured = this._config?.options?.view;
    let view: ViewId = views.includes(configured as ViewId) ? (configured as ViewId) : views[0];
    if (cfg?.options?.remember_selection !== false) {
      try {
        const v = parseShown(localStorage.getItem(this._modeKey), periods, views);
        mode = v.mode ?? mode;
        period = v.period ?? period;
        view = v.view ?? view;
      } catch {
        /* storage may be unavailable */
      }
    }
    if (!cfg || !hasEnergy(cfg)) mode = "power";
    this._mode = mode;
    this._period = period;
    this._view = view;
  }

  /** Remembers mode, period and view together, like the selection. */
  private _saveShown(): void {
    if (this._config?.options?.remember_selection === false) return;
    try {
      localStorage.setItem(this._modeKey, JSON.stringify({ mode: this._mode, period: this._period, view: this._view }));
    } catch {
      /* storage may be unavailable */
    }
  }

  private _showView(view: ViewId): void {
    this._view = view;
    this._saveShown();
    this._ensureEnergy();
  }

  private _setView(mode: "power" | "energy", period: EnergyPeriod): void {
    const changed = mode !== this._mode || period !== this._period;
    this._mode = mode;
    this._period = period;
    this._saveShown();
    if (!changed) return;
    // another period or the mode Now starts at the running period again
    this._offset = 0;
    // the store drops the numbers of the period that was shown and loads the new one
    this._ensureEnergy();
    this._recompute();
  }

  /** The offset that counts: browsing only exists in the energy mode. */
  private get _off(): number {
    return this._mode === "energy" ? this._offset : 0;
  }

  /** Browses the shown period back (-1) or forward (+1), never beyond the running one. */
  private _browse(step: number): void {
    const next = Math.min(0, this._offset + step);
    if (next === this._offset) return;
    this._offset = next;
    this._ensureEnergy();
    this._recompute();
  }

  /** The energy the card shows now: the sensors and the period of the energy mode; undefined in the power mode. */
  private _energyQuery(): EnergyQuery | undefined {
    if (this._mode !== "energy" || !this._config) return undefined;
    return { ids: collectEnergyIds(this._config), period: this._period, offset: this._off || undefined };
  }

  /** The energy of today, the second value of the power mode. */
  private _todayQuery(): EnergyQuery {
    return { ids: collectEnergyIds(this._config!), period: "today" };
  }

  /**
   * Which second value the nodes show now (options.secondary_value): the energy of today in the power mode
   * (only with energy sensors), the power now in the energy mode; undefined for none.
   */
  private _secondKind(): "today" | "power" | "cost" | undefined {
    const cfg = this._config;
    const sv = cfg?.options?.secondary_value ?? "none";
    if (!cfg) return undefined;
    // the costs of the shown period, in the power mode of today
    if (sv === "cost") return this._costsOn ? "cost" : undefined;
    if (this._mode === "power") return (sv === "auto" || sv === "today") && hasEnergy(cfg) ? "today" : undefined;
    return sv === "auto" || sv === "power" ? "power" : undefined;
  }

  /** The second line of a node or a consumer, or undefined when it has no second value. */
  private _secondLabel(key: string): string | undefined {
    const v = this._second.get(key);
    if (v === undefined) return undefined;
    const kind = this._secondKind();
    if (kind === "cost") {
      const saved = this._config?.options?.show_savings ? this._costs?.result.saved.get(key) : undefined;
      return this._money(v) + (saved !== undefined && saved >= 0.005 ? ` · ${this._t("saved_short").replace("{0}", this._money(saved))}` : "");
    }
    return this._t(kind === "today" ? "second_today" : "second_power").replace("{0}", this._fmtAs(kind === "today" ? "energy" : "power", v));
  }

  /** Tooltip of a second line with costs: "2,1 kWh, davon 0,6 kWh aus dem Netz, 0,18 €". */
  private _secondTitle(key: string): string | undefined {
    const r = this._costs?.result;
    if (this._secondKind() !== "cost" || !r || !r.nodes.has(key)) return undefined;
    const energy = r.energy.get(key);
    if (energy === undefined) return this._money(r.nodes.get(key)!);
    return this._t("cost_tip")
      .replace("{0}", this._fmtAs("energy", energy))
      .replace("{1}", this._fmtAs("energy", r.fromGrid.get(key) ?? 0))
      .replace("{2}", this._money(r.nodes.get(key)!)) + this._savedTip(key);
  }

  /** "\nGespart 0,32 €, weil Solar und Akku es lieferten" (options.show_savings), or an empty text. */
  private _savedTip(key: string): string {
    const saved = this._config?.options?.show_savings ? this._costs?.result.saved.get(key) : undefined;
    return saved !== undefined && saved >= 0.005 ? `\n${this._t("saved_tip").replace("{0}", this._money(saved))}` : "";
  }

  // ---------- costs ----------

  /** The costs can be shown: a price and an energy counter on the grid. */
  private get _costsOn(): boolean {
    const cfg = this._config;
    return !!cfg && hasPrice(cfg) && (cfg.sources ?? []).some((s) => s.type === "grid" && !!s.energy_entity);
  }

  /** The period of the costs: the one of the energy mode, today in the power mode. */
  private get _costPeriod(): EnergyPeriod {
    return this._mode === "energy" ? this._period : "today";
  }

  /** The cost statistics Home Assistant keeps for the grid in the Energy dashboard, when they exist. */
  private _haCostIds(): { cost?: string; feedIn?: string } {
    const grid = (this._config?.sources ?? []).find((s) => s.type === "grid" && s.energy_entity);
    const has = (id: string | undefined) => (id && this._hass?.states[id] ? id : undefined);
    return {
      cost: has(grid?.energy_entity && `${grid.energy_entity}_cost`),
      feedIn: has(grid?.energy_entity_return && `${grid.energy_entity_return}_compensation`),
    };
  }

  /** The hourly energy of all counters in the cost period (the base of the costs and of the origin). */
  private _hourlyQuery(): EnergyQuery {
    return { ids: collectEnergyIds(this._config!), period: this._costPeriod, offset: this._off || undefined, stat: "hour", incremental: true };
  }

  /** The origin can be shown: the option is on, there are energy counters of at least two kinds of sources, and the list is shown. */
  private get _originOn(): boolean {
    const cfg = this._config;
    return !!cfg?.options?.show_origin && !this._compact && cfg.options.show_consumers !== false && originKinds(cfg).length > 0;
  }

  private _computeOrigin(): OriginResult | undefined {
    const rows = this._energyStore.series(this._hourlyQuery());
    if (!rows || !this._config) return undefined;
    const b = periodBounds(this._costPeriod, new Date(), this._timeZone, this._firstWeekday, this._off, this._billingDay);
    return computeOrigin({ cfg: this._config, rows, starts: bucketStarts(b.start, b.end, "hour", this._timeZone), end: b.end.getTime(), timeZone: this._timeZone });
  }

  /** Hourly energy and prices of the cost period (loaded incrementally) and the cost statistics of Home Assistant. */
  private _costQueries(): EnergyQuery[] {
    if (!this._costsOn) return [];
    const cfg = this._config!;
    const period = this._costPeriod;
    const offset = this._off || undefined;
    const out: EnergyQuery[] = [this._hourlyQuery()];
    const prices = [cfg.options?.price_entity, cfg.options?.feed_in_price_entity, ...(cfg.sources ?? []).map((s) => s.price_entity)].filter((e): e is string => !!e);
    if (prices.length) out.push({ ids: prices, period, offset, stat: "hour", kind: "mean", incremental: true });
    const ha = Object.values(this._haCostIds()).filter((e): e is string => !!e);
    if (ha.length) out.push({ ids: ha, period, offset, kind: "change" });
    return out;
  }

  private _computeCosts(): { result: CostResult; ha?: number; haFeedIn?: number; fee?: BaseFee } | undefined {
    if (!this._costsOn || !this._hass) return undefined;
    const cfg = this._config!;
    const o = cfg.options ?? {};
    const queries = this._costQueries();
    const rows = this._energyStore.series(queries[0]);
    if (!rows) return undefined;
    const priceQ = queries.find((q) => q.kind === "mean");
    const haQ = queries.find((q) => q.kind === "change");
    const priceRows = priceQ ? this._energyStore.series(priceQ) : undefined;
    const now = new Date();
    const b = periodBounds(this._costPeriod, now, this._timeZone, this._firstWeekday, this._off, this._billingDay);
    const gridPrices = new Map<string, PriceInput>();
    for (const s of cfg.sources ?? []) {
      if (s.price !== undefined) gridPrices.set(s.entity, { fixed: s.price });
      else if (s.price_entity) gridPrices.set(s.entity, { rows: priceRows?.get(s.price_entity) });
    }
    const result = computeCosts({
      cfg,
      rows,
      starts: bucketStarts(b.start, b.end, "hour", this._timeZone),
      end: b.end.getTime(),
      until: this._off < 0 ? b.end.getTime() : now.getTime(),
      price: o.price !== undefined ? { fixed: o.price } : o.price_entity ? { rows: priceRows?.get(o.price_entity) } : undefined,
      gridPrices,
      feedInPrice:
        o.feed_in_price !== undefined
          ? { fixed: o.feed_in_price }
          : o.feed_in_price_entity
            ? { rows: priceRows?.get(o.feed_in_price_entity) }
            : undefined,
    });
    if (!result) return undefined;
    const ids = this._haCostIds();
    const ha = haQ ? this._energyStore.values(haQ) : undefined;
    // the base fee belongs to the whole home: the shown period up to now, or the whole finished one
    const fee = baseFee(o.base_fee, b.start, this._off < 0 ? b.end : now, this._timeZone);
    return { result, ha: ids.cost ? ha?.get(ids.cost) : undefined, haFeedIn: ids.feedIn ? ha?.get(ids.feedIn) : undefined, fee };
  }

  /** An amount in the currency of the options, else the one of Home Assistant. */
  private _money(v: number): string {
    const currency = this._config?.options?.currency ?? this._hass?.config?.currency ?? "EUR";
    try {
      return new Intl.NumberFormat(this._hass?.locale?.language ?? this._hass?.language, { style: "currency", currency }).format(v);
    } catch {
      return `${v.toFixed(2)} ${currency}`;
    }
  }

  /** Tells the store what the card shows; it loads what it does not have yet. */
  private _ensureEnergy(): void {
    if (!this._config || !this._hass) return;
    const query = this._energyQuery();
    // in the power mode the energy of today is loaded for the second value, in the same rhythm
    const wanted = query ? [query] : this._secondKind() === "today" || this._dayOn ? [this._todayQuery()] : [];
    // the timeline also needs the previous period and, for a week or a month, the day today is compared with
    if (this._showsTimeline) wanted.push(...this._timelineQueries());
    this._ensureForecast();
    // the costs need the hours of their period and the prices
    wanted.push(...this._costQueries());
    // the origin needs the same hours of energy; when the costs load them already, the query is shared
    if (this._originOn && !this._costsOn) wanted.push(this._hourlyQuery());
    // base load and standby look at the hourly means of power sensors
    wanted.push(...this._powerStatQueries());
    if (this._budgetOn) wanted.push(this._yearQuery());
    this._energyStore.want(wanted);
  }

  // ---------- solar forecast ----------

  /** Asks Home Assistant for the solar forecast of the Energy dashboard when the timeline shows it and the last answer is old. */
  private _ensureForecast(): void {
    if (!this._config?.options?.show_pv_forecast || !this._showsTimeline || !this._hass || this._forecastBusy) return;
    if (this._forecast && Date.now() - this._forecastAt < FORECAST_REFRESH_MS) return;
    this._forecastBusy = true;
    this._forecastAt = Date.now();
    this._hass
      .callWS<unknown>({ type: "energy/solar_forecast" })
      .then((r) => {
        this._forecast = parseSolarForecast(r);
      })
      .catch(() => {
        // no forecast integration: the timeline stays without the line
        this._forecast = new Map();
      })
      .finally(() => {
        this._forecastBusy = false;
        this.requestUpdate();
      });
  }

  // ---------- base load and standby ----------

  /** Hourly means of the home (the last 7 nights) and of the consumers (the last day), each only when its option is on. */
  private _powerStatQueries(): EnergyQuery[] {
    const cfg = this._config;
    if (!cfg) return [];
    const out: EnergyQuery[] = [];
    const home = homePowerIds(cfg);
    if (cfg.options?.show_base_load === true && home.length) {
      out.push({ ids: home, period: "today", hours: BASE_LOAD_NIGHTS * 24, stat: "hour", kind: "mean" });
    }
    const consumers = this._consumerIds();
    if ((cfg.options?.standby_watts ?? 0) > 0 && consumers.length) {
      out.push({ ids: consumers, period: "today", hours: STANDBY_HOURS, stat: "hour", kind: "mean" });
    }
    return out;
  }

  /** The name of a consumer: its own, the friendly name of its sensor, or a stand-in while it has no sensor yet. */
  private _consumerName(c: ConsumerNode): string {
    if (c.name) return c.name;
    if (c.noSensor) return this._t("consumer_unnamed");
    return String(this._hass?.states[c.entity]?.attributes.friendly_name ?? c.entity);
  }

  private _consumerIds(): string[] {
    const cfg = this._config;
    const rooms = [...(cfg?.rooms ?? []), ...(cfg?.floors ?? []).flatMap((f) => f.rooms ?? [])];
    const all = [...rooms.flatMap((r) => r.consumers ?? []), ...(cfg?.consumers ?? [])];
    return [...new Set(all.flatMap((c) => (c.entity ? [c.entity] : [])))];
  }

  /** The base load in watts, undefined while it is not known (not asked for, no statistics yet, no night in them). */
  private _baseLoad(): number | undefined {
    const cfg = this._config;
    const q = this._powerStatQueries().find((x) => x.hours === BASE_LOAD_NIGHTS * 24);
    const series = q ? this._energyStore.series(q) : undefined;
    return cfg && series ? baseLoad(homePowerRows(cfg, series), this._timeZone) : undefined;
  }

  /** Consumers that run all the time: no hourly mean of the last day below `options.standby_watts`. */
  private _standby(): Set<string> {
    const watts = this._config?.options?.standby_watts ?? 0;
    const q = this._powerStatQueries().find((x) => x.hours === STANDBY_HOURS);
    const series = q ? this._energyStore.series(q) : undefined;
    if (!series || watts <= 0) return new Set();
    return new Set([...series].filter(([, rows]) => runsContinuously(rows, watts)).map(([id]) => id));
  }

  private get _timeZone(): string {
    return this._hass?.config?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  /** Day of the month the billing period starts on (options.billing_start_day); 1 without the option. */
  private get _billingDay(): number {
    return this._config?.options?.billing_start_day ?? 1;
  }

  private get _firstWeekday(): number {
    const hass = this._hass;
    return firstWeekdayIndex(hass?.locale?.first_weekday, hass?.locale?.language ?? hass?.language);
  }

  /** Loads a query; a refresh of an incremental query only from `since` on, unless a new period has begun. */
  private async _loadEnergy(q: EnergyQuery, since?: number) {
    // a rolling window ends now and starts at a full hour; a period is a day, a week or a month
    const now = new Date();
    const { start, end } = q.hours
      ? { start: new Date(Math.floor((now.getTime() - q.hours * 3_600_000) / 3_600_000) * 3_600_000), end: now }
      : q.year
        ? { start: q.yearStart ? localMidnight(...q.yearStart, this._timeZone) : localMidnight(localDate(now, this._timeZone)[0], 1, 1, this._timeZone), end: now }
        : periodRange(q.period, now, this._timeZone, this._firstWeekday, q.offset, this._billingDay);
    const from = since !== undefined && since >= start.getTime() ? since : undefined;
    const series = await loadStatSeries(this._hass!, q.ids, from !== undefined ? new Date(from) : start, end, q.stat ?? statPeriodFor(q.period), q.kind);
    return { series, since: from };
  }

  // ---------- sankey ----------

  private get _showsSankey(): boolean {
    return !this._compact && this._view === "sankey" && this._views.includes("sankey");
  }

  /** The diagram of this frame: the selection decides which rooms and consumers are drawn. */
  private _sankeyContext(model: EnergyModel, sel: ResolvedSelection): SankeyContext {
    const energy = this._mode === "energy";
    // the same selection as the path and the list: the largest floor until a floor is chosen
    const floor = sel.floor !== undefined ? model.floors[sel.floor] : undefined;
    const room = sel.room !== undefined ? sel.rooms[sel.room] : undefined;
    const graph = buildSankey({
      model,
      floorId: floor?.id,
      roomId: room?.id,
      showUnassigned: this._config?.options?.show_unassigned !== false,
      energy,
      text: {
        unassigned: this._t("unassigned"),
        unassignedIn: (name) => this._t("unassigned_in").replace("{0}", name),
        feedIn: this._t("sankey_feed_in"),
        charge: this._t("sankey_charge"),
        consumer: (c) => this._consumerName(c),
      },
    });
    const selected = new Set<string>();
    if (floor) selected.add(`f:${floor.id}`);
    if (room) selected.add(`r:${room.id}`);
    return {
      width: this._width || 320,
      graph,
      selected,
      fmt: (v) => this._fmt(v),
      splitNote: this._t("sankey_split"),
      empty: this._t("sankey_empty"),
      click: (n) => this._sankeyClick(n, floor?.id, room?.id),
      clickable: (n) => ["source", "consumer", "floor", "room"].includes(n.ref.kind),
      animate: !energy && this._config?.options?.animation !== false,
    };
  }

  /** Floors and rooms are selected (a second click clears the selection again); sources and consumers open their dialog. */
  private _sankeyClick(n: SankeyGraphNode, floorId?: string, roomId?: string): void {
    const ref = n.ref;
    if (ref.kind === "source" || ref.kind === "consumer") this._moreInfo(ref.entity);
    else if (ref.kind === "floor") this._select(floorId === ref.id ? { floor: null } : { floor: ref.id });
    else if (ref.kind === "room") {
      const floor = ref.floor ?? floorId;
      this._select(roomId === ref.id ? { floor, room: null } : { floor, room: ref.id });
    }
  }

  // ---------- timeline ----------

  /** The timeline is chosen and offered (it needs an energy sensor). */
  private get _showsTimeline(): boolean {
    return !this._compact && this._view === "timeline" && this._views.includes("timeline");
  }

  /** The period of the timeline: the one of the energy mode, "today" in the power mode (the timeline has no live value). */
  private get _timelinePeriod(): EnergyPeriod {
    return this._mode === "energy" ? this._period : "today";
  }

  /** Running and previous period; a week or a month also the hours of the day today is compared with. */
  private _timelineQueries(): EnergyQuery[] {
    const ids = collectEnergyIds(this._config!);
    const period = this._timelinePeriod;
    const o = this._off;
    const out: EnergyQuery[] = [
      { ids, period, offset: o || undefined },
      { ids, period, offset: o - 1 },
    ];
    // a period that is over is compared as a whole, only the running one needs the hours of the day
    if (period !== "today" && o === 0) out.push({ ids, period: "today", offset: -comparisonDayBack(period, new Date(), this._timeZone) });
    if (this._yearOn) out.push({ ids, period, offset: o - (period === "week" ? 52 : 12) });
    return out;
  }

  /** options.compare_last_year and the timeline shows a week or a month. */
  private get _yearOn(): boolean {
    const p = this._timelinePeriod;
    return !!this._config?.options?.compare_last_year && this._showsTimeline && (p === "week" || p === "month");
  }

  /** Values per bar of a period, or undefined while its rows are not there. */
  private _series(q: EnergyQuery, starts: number[], end: number): TimelineSeries | undefined {
    const rows = this._energyStore.series(q);
    return rows ? treeSeries(this._config!, rows, starts, end) : undefined;
  }

  private _timelineContext(model: EnergyModel, sel: ResolvedSelection): TimelineContext {
    const cfg = this._config!;
    const tz = this._timeZone;
    const fw = this._firstWeekday;
    const lang = this._hass?.locale?.language ?? this._hass?.language;
    const now = new Date();
    const period = this._timelinePeriod;
    const unit = bucketUnitFor(period);
    const queries = this._timelineQueries();
    const [q, qPrev] = queries;
    // the order is: running, previous, the day compared with (a running week or month), the year ago
    const qDay = this._timelinePeriod !== "today" && this._off === 0 ? queries[2] : undefined;
    const qYear = this._yearOn ? queries[queries.length - 1] : undefined;
    const o = this._off;
    const cur = periodBounds(period, now, tz, fw, o, this._billingDay);
    const prev = periodBounds(period, now, tz, fw, o - 1, this._billingDay);
    const starts = bucketStarts(cur.start, cur.end, unit, tz);
    const prevStarts = bucketStarts(prev.start, prev.end, unit, tz);
    const series = this._series(q, starts, cur.end.getTime());
    const prevSeries = this._series(qPrev, prevStarts, prev.end.getTime());
    // the same week / month a year ago: bars by position, so a month of another length just has more or fewer bars
    const yearB = qYear ? periodBounds(period, now, tz, fw, qYear.offset ?? 0, this._billingDay) : undefined;
    const yearStarts = yearB ? bucketStarts(yearB.start, yearB.end, unit, tz) : undefined;
    const yearSeries = qYear && yearStarts && yearB ? this._series(qYear, yearStarts, yearB.end.getTime()) : undefined;
    const zeros = starts.map(() => 0);

    // the stack follows the selection: the floors of the home, the rooms of a floor, the consumers of a room
    const floor = sel.floor !== undefined ? model.floors[sel.floor] : undefined;
    const room = sel.room !== undefined ? sel.rooms[sel.room] : undefined;
    const floors = model.floors.length > 0;
    let stacks: TimelineStack[];
    let shown: (s: TimelineSeries | undefined) => number[] | undefined;
    if (room) {
      stacks = room.consumers.flatMap((c) => {
        if (c.noSensor) return [];
        const v = series?.consumers.get(c.entity);
        if (!v && series) return [];
        const name = this._consumerName(c);
        return [{ id: c.entity, name: String(name), values: v ?? zeros, pick: () => this._moreInfo(c.entity) }];
      });
      shown = (s) => s?.rooms.get(room.id);
    } else if (floor) {
      stacks = floor.rooms.flatMap((r) => {
        const v = series?.rooms.get(r.id);
        if (!v && series) return [];
        return [{ id: r.id, name: r.name, color: r.color, values: v ?? zeros, pick: () => this._select({ ...this._sel, room: r.id }) }];
      });
      shown = (s) => s?.floors.get(floor.id);
    } else {
      const children = floors ? model.floors : model.rooms;
      stacks = children.flatMap((n) => {
        const v = floors ? series?.floors.get(n.id) : series?.rooms.get(n.id);
        if (!v && series) return [];
        const pick = floors ? () => this._select({ floor: n.id }) : () => this._select({ room: n.id });
        return [{ id: n.id, name: n.name, color: n.color, values: v ?? zeros, pick }];
      });
      // consumers directly under the home are part of the stack of the home
      for (const c of model.consumers) {
        if (c.noSensor) continue;
        const v = series?.consumers.get(c.entity);
        if (!v && series) continue;
        const name = this._consumerName(c);
        stacks.push({ id: c.entity, name: String(name), values: v ?? zeros, pick: () => this._moreInfo(c.entity) });
      }
      shown = (s) => s?.home;
    }

    const hourOf = (t: number) => localTime(new Date(t), tz).hour;
    const two = (h: number) => String(h).padStart(2, "0");
    const dayName = (t: number) => new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: tz }).format(new Date(t));
    const dayNum = (t: number) => new Intl.DateTimeFormat(lang, { day: "numeric", timeZone: tz }).format(new Date(t));
    const barTime = (i: number) =>
      unit === "hour" ? this._t("tl_hour").replace("{0}", two(hourOf(starts[i]))).replace("{1}", two((hourOf(starts[i]) + 1) % 24)) : `${dayName(starts[i])} ${dayNum(starts[i])}.`;

    const kpis: TimelineKpi[] = [];
    const values = shown(series);
    // a period that is over counts up to its end
    const nowMs = o < 0 ? cur.end.getTime() : now.getTime();
    const fullHour = two(localTime(new Date(nowMs - (nowMs - cur.start.getTime()) % 3_600_000), tz).hour);
    if (values) {
      const dayRows = qDay ? this._energyStore.series(qDay) : undefined;
      const day = qDay ? periodBounds("today", now, tz, fw, qDay.offset) : undefined;
      const dayStarts = day ? bucketStarts(day.start, day.end, "hour", tz) : undefined;
      const daySeries = dayRows && dayStarts && day ? treeSeries(cfg, dayRows, dayStarts, day.end.getTime()) : undefined;
      const prevValues = shown(prevSeries);
      const cmp = compareWithPrevious({
        unit,
        now: nowMs,
        whole: o < 0,
        starts,
        values,
        prevStarts,
        prevValues: prevValues ?? prevStarts.map(() => 0),
        dayStarts,
        dayValues: shown(daySeries),
      });
      const before = this._t(period === "today" ? "tl_before_today" : period === "week" ? "tl_before_week" : period === "billing" ? "tl_before_billing" : "tl_before_month");
      const totalLabel = o < 0 ? this._t("tl_total") : period === "today" ? this._t("tl_until").replace("{0}", fullHour) : this._t(period === "week" ? "tl_week" : period === "billing" ? "tl_billing" : "tl_month");
      kpis.push({ value: this._fmtAs("energy", cmp.current), label: totalLabel });
      if (prevValues && cmp.change !== null && (period === "today" || o < 0 || dayRows)) {
        const pct = Math.round(cmp.change * 100);
        const vs = o < 0 ? this._t("tl_vs").replace("{0}", before) : period === "today" ? this._t("tl_vs_day").replace("{0}", fullHour) : this._t(period === "week" ? "tl_vs_week" : period === "billing" ? "tl_vs_billing" : "tl_vs_month");
        kpis.push({ value: `${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct)} %`, label: vs, tone: pct > 0 ? "up" : pct < 0 ? "down" : undefined });
      }
      // against the same days of the last year: the days that are over (the running day only partly counts, so it is left out)
      const yearValues = shown(yearSeries);
      if (yearValues?.some((v) => v > 0)) {
        const upTo = o < 0 ? values.length : Math.max(0, starts.findIndex((t, i) => nowMs >= t && nowMs < (starts[i + 1] ?? cur.end.getTime())));
        const then = yearValues.slice(0, upTo).reduce((s, v) => s + v, 0);
        if (upTo > 0 && then > 0) {
          const pct = Math.round((values.slice(0, upTo).reduce((s, v) => s + v, 0) / then - 1) * 100);
          kpis.push({ value: `${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct)} %`, label: this._t(period === "week" ? "tl_vs_year_week" : "tl_vs_year_month"), tone: pct > 0 ? "up" : pct < 0 ? "down" : undefined });
        }
      }
      const peak = peakIndex(values);
      if (peak >= 0) kpis.push({ value: this._fmtAs("energy", values[peak]), label: this._t("tl_peak").replace("{0}", barTime(peak)) });
    }

    const prevKey = o < 0 ? (period === "today" ? "tl_before_today" : period === "week" ? "tl_before_week" : period === "billing" ? "tl_before_billing" : "tl_before_month") : period === "today" ? "tl_prev_today" : period === "week" ? "tl_prev_week" : period === "billing" ? "tl_prev_billing" : "tl_prev_month";
    const nowIndex = o < 0 ? -1 : starts.findIndex((t, i) => nowMs >= t && nowMs < (starts[i + 1] ?? cur.end.getTime()));
    const axisNumber = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
    return {
      width: this._width || 320,
      stacks,
      previous: shown(prevSeries),
      previousLabel: this._t(prevKey),
      lastYear: shown(yearSeries)?.some((v) => v > 0) ? shown(yearSeries) : undefined,
      lastYearLabel: this._t(period === "week" ? "tl_year_week" : "tl_year_month"),
      // only the running period: the forecast looks ahead from today
      forecast: cfg.options?.show_pv_forecast && o === 0 && this._forecast ? forecastBars(this._forecast, starts, cur.end.getTime()) : undefined,
      forecastLabel: this._t("tl_forecast"),
      kpis,
      axisLabel: (i) =>
        unit === "hour"
          ? hourOf(starts[i]) % 6 === 0 && (i === 0 || hourOf(starts[i - 1]) !== hourOf(starts[i]))
            ? two(hourOf(starts[i]))
            : undefined
          : period === "week"
            ? dayName(starts[i])
            : i % 7 === 0
              ? dayNum(starts[i])
              : undefined,
      barTitle: (i, st, v) => `${barTime(i)} · ${st.name} ${this._fmtAs("energy", v)}`,
      axisValue: (wh) => axisNumber.format(wh / 1000),
      nowIndex,
      nowLabel: this._t("tl_now"),
      loading: series ? undefined : this._t("energy_loading"),
    };
  }

  /** The path of the head; in the timeline its parts select the home or the floor again (there are no nodes to click). */
  private _renderPath(model: EnergyModel, home: string, floor?: { id: string; name: string }, room?: { name: string }): TemplateResult {
    if (!this._showsTimeline) return html`${[home, floor?.name, room?.name].filter(Boolean).join(" › ")}`;
    const toHome = () => this._select(model.floors.length ? { floor: null } : { room: null });
    return html`<button class="crumb" @click=${toHome}>${home}</button>${floor
        ? html` › <button class="crumb" @click=${() => this._select({ floor: floor.id })}>${floor.name}</button>`
        : nothing}${room ? html` › <span>${room.name}</span>` : nothing}`;
  }

  private _renderModeSwitch(cfg: EnergyCardConfig): TemplateResult | typeof nothing {
    if (!hasEnergy(cfg)) return nothing;
    const periods = offeredPeriods(cfg.options?.energy_periods, cfg.options?.billing_start_day !== undefined);
    const query = this._energyQuery();
    const status = query ? this._energyStore.status(query) : "idle";
    const items: Array<{ mode: "power" | "energy"; period: EnergyPeriod; label: string; on: boolean }> = [
      { mode: "power", period: this._period, label: this._t("mode_now"), on: this._mode === "power" },
      ...periods.map((p) => ({ mode: "energy" as const, period: p, label: this._t(`period_${p}`), on: this._mode === "energy" && this._period === p })),
    ];
    return html`
      <div class="modes" role="group" aria-label=${this._t("period_label")}>
        ${items.map(
          (i) => html`<button class=${i.on ? "on" : ""} aria-pressed=${i.on} @click=${() => this._setView(i.mode, i.period)}>${i.label}</button>`,
        )}
        ${this._mode === "energy" ? this._renderBrowse() : nothing}
        ${status === "loading" ? html`<span class="status">${this._t("energy_loading")}</span>` : nothing}
        ${status === "error" ? html`<span class="status warn">${this._t("energy_error")}</span>` : nothing}
      </div>
    `;
  }

  /** Arrows to browse back through the periods and the name of the period shown when it is not the running one. */
  private _renderBrowse(): TemplateResult {
    const label = periodLabel(this._period, this._offset, new Date(), this._timeZone, this._firstWeekday, this._hass?.locale?.language ?? this._hass?.language, {
      yesterday: this._t("yesterday"),
      week: (n) => this._t("week_n").replace("{0}", String(n)),
    }, this._billingDay);
    return html`<span class="browse">
      <button class="arrow" aria-label=${this._t("browse_prev")} title=${this._t("browse_prev")} @click=${() => this._browse(-1)}>‹</button>
      ${label ? html`<span class="browse-label">${label}</span>` : nothing}
      <button class="arrow" aria-label=${this._t("browse_next")} title=${this._t("browse_next")} ?disabled=${this._offset >= 0} @click=${() => this._browse(1)}>›</button>
    </span>`;
  }

  /** Mode switch and, with two views or more, the view switch to its right. */
  private _renderSwitches(cfg: EnergyCardConfig): TemplateResult | typeof nothing {
    const modes = this._renderModeSwitch(cfg);
    const views = this._views;
    if (views.length < 2 || this._compact) return modes;
    return html`
      <div class="switches">
        ${modes}
        <div class="views" role="group" aria-label=${this._t("view_label")}>
          ${views.map((v) => {
            const on = v === this._view;
            const label = this._t(`view_${v}`);
            return html`<button class=${on ? "on" : ""} aria-pressed=${on} title=${label} aria-label=${label} @click=${() => this._showView(v)}>
              <ha-icon icon=${VIEW_ICONS[v]}></ha-icon>
            </button>`;
          })}
        </div>
      </div>
    `;
  }

  // ---------- helpers ----------

  private _t(key: Key): string {
    return localize(this._hass?.locale?.language ?? this._hass?.language, key);
  }

  private _fmt(watts: number): string {
    return this._fmtAs(this._mode, watts);
  }

  /** Watts as power, or watt hours as energy, with the decimals and the unit of the options. */
  private _fmtAs(kind: "power" | "energy", value: number): string {
    const o = this._config?.options;
    const lang = this._hass?.locale?.language ?? this._hass?.language;
    if (kind === "energy") return formatEnergy(value, o?.decimals ?? 1, lang);
    return formatPower(value, o?.unit ?? "W", o?.decimals ?? 2, lang);
  }

  private _thresholds = resolveThresholds(undefined, undefined);

  private get _focus(): boolean {
    return this._config?.options?.focus_selected === true;
  }

  // ---------- actions ----------

  /** One gesture per element, so that a hold or a double tap survives the re-renders in between. */
  private _gestures = new Map<string, Gesture>();

  private _actionDeps(): ActionDeps {
    return {
      callService: (domain, service, data, target) => this._hass?.callService?.(domain, service, data, target),
      moreInfo: (id) => this._moreInfo(id),
      navigate: (path) => {
        history.pushState(null, "", path);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      },
      open: (url) => void window.open(url, "_blank", "noreferrer"),
      confirm: (text) => window.confirm(text),
      confirmText: this._t("confirm_action"),
    };
  }

  /**
   * What an element does on tap, hold and double tap: the actions of its configuration (the Home Assistant standard),
   * and for a tap without an action `fallback`, the click it always had (select a floor or room, open more-info).
   */
  private _bind(key: string, actions: NodeActions | undefined, fallback: () => void): ActionBinding {
    let gesture = this._gestures.get(key);
    if (!gesture) this._gestures.set(key, (gesture = new Gesture()));
    const real = (a: ActionConfig | undefined) => !!a && a.action !== "none";
    const run = (a: ActionConfig | undefined) => void runAction(a, actions?.entity, this._actionDeps());
    gesture.update({
      hold: real(actions?.hold),
      double: real(actions?.double),
      onTap: () => (actions?.tap ? run(actions.tap) : fallback()),
      onHold: () => run(actions?.hold),
      onDouble: () => run(actions?.double),
    });
    const g = gesture;
    return {
      click: () => g.click(),
      down: () => g.down(),
      up: () => g.up(),
      // a long press on a touch screen opens the context menu: not when the press is a hold action
      contextmenu: (e) => {
        if (real(actions?.hold)) e.preventDefault();
      },
    };
  }

  /** Turns the switch of a consumer on or off; before turning it off the card asks when `confirm_switch` is set. */
  private _toggleSwitch(entity: string, confirm: boolean): void {
    const on = this._hass?.states[entity]?.state === "on";
    if (on && confirm && !window.confirm(this._t("confirm_switch_off"))) return;
    void this._hass?.callService?.("homeassistant", on ? "turn_off" : "turn_on", { entity_id: entity });
  }

  private _moreInfo(entityId: string): void {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  // ---------- render ----------

  /** Everything the tree view needs for this frame. */
  private _treeContext(cfg: EnergyCardConfig, model: EnergyModel, sel: ResolvedSelection, home: string): TreeContext {
    return {
      config: cfg,
      model,
      sel,
      stored: this._sel,
      width: this._width,
      energy: this._mode === "energy",
      focus: this._focus && !this._compact,
      compact: this._compact,
      mix: cfg.options?.show_source_mix ? this._mix : undefined,
      linesBySource: cfg.options?.lines_by_source,
      lineMix: cfg.options?.lines_by_source ? this._mix : undefined,
      homeColor: this._mix?.find((m) => m.entity === this._dominant)?.color,
      ...this._sourceNotes(cfg, model),
      thresholds: this._thresholds,
      home,
      fmt: (w) => this._fmt(w),
      consumerName: (c) => this._consumerName(c),
      secondary: this._secondKind() !== undefined,
      second: (key) => this._secondLabel(key),
      secondTitle: (key) => this._secondTitle(key),
      t: (k) => this._t(k),
      select: (s) => this._select(s),
      moreInfo: (id) => this._moreInfo(id),
      bind: (key, actions, fallback) => this._bind(key, actions, fallback),
    };
  }

  /** The tiles of today can be shown: the option is on, the mode is Now, the card is not compact and there are energy sensors. */
  private get _dayOn(): boolean {
    const cfg = this._config;
    return !!cfg?.options?.show_day_values && this._mode === "power" && !this._compact && hasEnergy(cfg);
  }

  /** The yearly budget can be shown: the option is set, the mode is Now, the card is not compact and there are energy sensors. */
  private get _budgetOn(): boolean {
    const cfg = this._config;
    return !!cfg?.options?.year_budget_kwh && this._mode === "power" && !this._compact && hasEnergy(cfg);
  }

  /** The daily rows from the first of January until now, for the yearly budget. */
  private _yearQuery(): EnergyQuery {
    const o = this._config!.options;
    const yearStart = o?.billing_contract_start_month ? contractYearStart(new Date(), this._timeZone, o.billing_contract_start_month, this._billingDay) : undefined;
    return { ids: collectEnergyIds(this._config!), period: "month", stat: "day", year: true, yearStart };
  }

  /** The bar of the yearly budget (options.year_budget_kwh): the use since January against the straight pace through the year. */
  private _renderBudget(): TemplateResult | typeof nothing {
    if (!this._budgetOn) return nothing;
    const rows = this._energyStore.series(this._yearQuery());
    if (!rows) return nothing;
    const tz = this._timeZone;
    const now = new Date();
    const cm = this._config!.options?.billing_contract_start_month;
    const year = cm ? contractYear(now, tz, cm, this._billingDay) : (() => {
      const y = localDate(now, tz)[0];
      return { start: localMidnight(y, 1, 1, tz), next: localMidnight(y + 1, 1, 1, tz) };
    })();
    const start = year.start;
    const starts = bucketStarts(start, now, "day", tz);
    const used = treeSeries(this._config!, rows, starts, now.getTime()).home?.reduce((s, v) => s + v, 0);
    if (used === undefined) return nothing;
    const b = budgetStatus(used, this._config!.options!.year_budget_kwh!, yearPace(now, start, year.next));
    const pct = (v: number) => `${Math.round(v * 100)} %`;
    const text = this._t("budget_text").replace("{0}", this._fmtAs("energy", b.usedKwh * 1000)).replace("{1}", this._fmtAs("energy", b.budgetKwh * 1000)).replace("{2}", pct(b.share));
    const pace = this._t("budget_pace").replace("{0}", pct(b.pace)).replace("{1}", this._fmtAs("energy", b.projectedKwh * 1000));
    return html`<div class="budget" role="status">
      <div class="day-title">${this._t("budget_title")}${cm ? ` · ${this._t("budget_contract").replace("{0}", new Intl.DateTimeFormat(this._hass?.locale?.language ?? this._hass?.language, { timeZone: tz, day: "numeric", month: "numeric", year: "numeric" }).format(start))}` : ""}</div>
      <div class="budget-bar ${b.over ? "over" : ""}" style=${`--used:${Math.min(100, b.share * 100)}%;--pace:${b.pace * 100}%`}><i class="used"></i><i class="pace"></i></div>
      <div class="budget-text">${text}</div>
      <div class="budget-pace ${b.over ? "over" : ""}">${pace}</div>
    </div>`;
  }

  /** A price per kWh from the option (fixed or the state of the price sensor); undefined when it is not set or not readable. */
  private _priceNow(fixed: "price" | "feed_in_price", entity: "price_entity" | "feed_in_price_entity"): number | undefined {
    const o = this._config?.options;
    if (o?.[fixed] !== undefined) return o[fixed];
    const id = o?.[entity];
    const v = id ? Number(this._hass?.states[id]?.state) : NaN;
    return Number.isFinite(v) ? v : undefined;
  }

  /** The banner "surplus" above the diagram (options.show_surplus): the power fed into the grid and what using it at home saves. */
  private _renderSurplus(): TemplateResult | typeof nothing {
    const s = this._surplus;
    if (!s || this._compact) return nothing;
    const saving = s.savedPerHour !== undefined && s.savedPerHour > 0 ? ` ${this._t("surplus_saving").replace("{0}", this._money(s.savedPerHour))}` : "";
    const title = this._t("surplus_title").replace("{0}", this._fmt(s.watts));
    const text = this._t("surplus_text") + saving;
    const devices = this._config?.options?.surplus_devices && this._model ? surplusDevices(this._model, s.watts) : [];
    const chips = devices.map((d) => {
      const name = this._consumerName({ entity: d.entity, name: d.name } as ConsumerNode);
      const label = html`${name} <span class="surplus-w">${this._fmtAs("power", d.watts)}</span>`;
      return d.switchEntity
        ? html`<button class="surplus-chip" @click=${() => this._toggleSwitch(d.switchEntity!, d.confirmSwitch === true)}>${label}</button>`
        : html`<span class="surplus-chip">${label}</span>`;
    });
    return html`<div class="surplus" role="status">
      <ha-icon icon=${"mdi:white-balance-sunny"}></ha-icon>
      <div>
        <div class="surplus-title">${title}</div>
        <div class="surplus-text">${text}</div>
        ${chips.length ? html`<div class="surplus-devices"><span class="surplus-text">${this._t("surplus_devices")}</span>${chips}</div>` : nothing}
      </div>
    </div>`;
  }

  /** Hints about readings that do not add up (options.show_hints): only in the mode Now and not in the compact view. */
  private _renderHints(): TemplateResult | typeof nothing {
    if (!this._config?.options?.show_hints || this._mode !== "power" || this._compact || !this._model) return nothing;
    const hints = plausibilityHints(this._model);
    if (!hints.length) return nothing;
    const text = (h: (typeof hints)[number]): string =>
      h.kind === "balance"
        ? this._t(h.value > 0 ? "hint_balance_more" : "hint_balance_less").replace("{0}", this._fmt(Math.abs(h.value)))
        : h.kind === "rooms"
          ? this._t("hint_rooms").replace("{0}", this._fmt(h.value))
          : this._t("hint_unavailable").replace("{0}", String(h.value));
    return html`<div class="hints" role="status">${hints.map((h) => html`<div class="hint"><ha-icon icon=${"mdi:alert-outline"}></ha-icon><span>${text(h)}</span></div>`)}</div>`;
  }

  /** The bar of today's values under the diagram (options.show_day_values). */
  private _renderDay(): TemplateResult | typeof nothing {
    const tiles = this._day;
    if (!this._dayOn || !tiles?.length) return nothing;
    const label = (t: DayTile): string => (t.kind === "autarky" ? `${Math.round((t.share ?? 0) * 100)} %` : t.kind === "battery" ? `+${this._fmtAs("energy", t.wh)} / −${this._fmtAs("energy", t.whOut ?? 0)}` : this._fmtAs("energy", t.wh));
    const color: Record<DayTile["kind"], string> = { solar: SOURCE_COLORS.solar, import: SOURCE_COLORS.grid, export: SOURCE_COLORS.grid, battery: SOURCE_COLORS.battery, home: "var(--_accent)", autarky: "var(--_accent)" };
    return html`<div class="today-values">
      ${this._config?.options?.show_day_title === false ? nothing : html`<div class="day-title">${this._t("day_title")}</div>`}
      <div class="day-tiles">
        ${tiles.map((t) => html`<div class="day-tile"><span class="day-name" style=${`color:${color[t.kind]}`}>● ${this._t(`day_${t.kind}` as Key)}</span><span class="day-value">${label(t)}</span></div>`)}
      </div>
    </div>`;
  }

  /** "17:06", with the weekday when it is not today: the clock time a forecast ends at, in the time zone of Home Assistant. */
  private _clock(at: number): string {
    const lang = this._hass?.locale?.language ?? this._hass?.language;
    const tz = this._timeZone;
    const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(at);
    const day = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(t);
    if (day(at) === day(Date.now())) return time;
    return `${new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: tz }).format(at)} ${time}`;
  }

  /** "55 min" or "10 h 5 min" */
  private _span(minutes: number): string {
    const m = Math.max(1, Math.round(minutes));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }

  /**
   * The notes under the sources (options.show_battery_forecast, options.show_solar_split): only in the mode Now and
   * not in the compact view. `noteLine` is set as soon as a source can have a note, also while it has none, so the
   * diagram does not jump.
   */
  private _sourceNotes(cfg: EnergyCardConfig, model: EnergyModel): { notes?: Map<string, SourceNote>; noteLine?: boolean } {
    const o = cfg.options;
    if (this._mode === "energy" || this._compact || (!o?.show_battery_forecast && !o?.show_solar_split && !o?.show_battery_bar)) return {};
    const notes = new Map<string, SourceNote>();
    let line = false;
    if (o.show_battery_bar) {
      for (const s of model.sources) {
        if (s.type !== "battery") continue;
        line = true;
        if (s.soc === undefined || !s.valid) continue;
        const soc = Math.min(100, Math.max(0, s.soc));
        notes.set(s.entity, { kind: "text", text: "", title: `${Math.round(soc)} %`, bar: { soc, reserve: s.reserve ?? 0, max: s.max ?? 100 } });
      }
    }
    if (o.show_battery_forecast) {
      for (const s of model.sources) {
        const capacity = cfg.sources?.find((c) => c.entity === s.entity)?.capacity_kwh;
        if (s.type !== "battery" || !capacity) continue;
        line = true;
        const prev = notes.get(s.entity);
        const bar = prev?.kind === "text" ? prev.bar : undefined;
        const f = batteryForecast(s, capacity, Date.now());
        if (f) notes.set(s.entity, { kind: "text", text: this._t(f.kind === "full" ? "battery_full_at" : "battery_empty_at").replace("{0}", this._clock(f.at)), title: this._t("battery_in").replace("{0}", this._span(f.minutes)), bar });
      }
    }
    if (o.show_solar_split) {
      const first = model.sources.find((s) => s.type === "solar");
      if (first) {
        line = true;
        const sp = solarSplit(model);
        if (sp) {
          const pct = (w: number) => Math.round((w / sp.produced) * 100);
          notes.set(first.entity, {
            kind: "split",
            home: pct(sp.home),
            battery: pct(sp.battery),
            grid: pct(sp.grid),
            title: this._t("split_title").replace("{0}", this._fmt(sp.home)).replace("{1}", this._fmt(sp.battery)).replace("{2}", this._fmt(sp.grid)),
          });
        }
      }
    }
    return { notes, noteLine: line };
  }

  private get _homeName(): string {
    return this._hass?.config?.location_name ?? this._t("home");
  }

  /** Positions of the diagram, before every render: `render()` only reads them. */
  protected willUpdate(): void {
    const model = this._model;
    if (this._error || !this._config || !model) {
      this._tree.reset();
      this._sankey.reset();
      return;
    }
    if (this._showsSankey) {
      this._sankey.prepare(this._sankeyContext(model, this._resolve(model)));
      return;
    }
    this._tree.prepare(this._treeContext(this._config, model, this._resolve(model), this._homeName));
  }

  protected render(): TemplateResult {
    if (this._error) return html`<ha-card><div class="error">${this._error}</div></ha-card>`;
    const cfg = this._config;
    const model = this._model;
    if (!cfg || !model || (!this._showsTimeline && !this._showsSankey && !this._tree.ready)) return html`<ha-card></ha-card>`;

    const sel = this._resolve(model);
    const floor = sel.floor !== undefined ? model.floors[sel.floor] : undefined;
    const room = sel.room !== undefined ? sel.rooms[sel.room] : undefined;
    const home = this._homeName;
    const allFloors = model.floors.length > 0 && sel.floor === undefined;
    // No single room selected: all rooms of the visible row count as selected.
    const allRooms = sel.rooms.length > 0 && !room;
    const detailRoom: RoomNode | undefined = allFloors
      ? {
          id: "",
          name: home,
          icon: "mdi:home",
          watts: model.floors.reduce((sum, f) => sum + f.watts, 0) + model.consumers.reduce((sum, c) => sum + c.watts, 0),
          consumers: [...model.floors.flatMap((f) => f.rooms.flatMap((r) => r.consumers)), ...model.consumers],
        }
      : allRooms
      ? {
          id: floor?.id ?? "",
          name: floor?.name ?? home,
          icon: floor?.icon ?? "mdi:home",
          color: floor?.color,
          // a floor with its own meter shows the metered value, like its node
          // without floors the consumers directly under the home belong to the whole home
          watts: floor ? floor.watts : sel.rooms.reduce((sum, r) => sum + r.watts, 0) + model.consumers.reduce((sum, c) => sum + c.watts, 0),
          consumers: [...sel.rooms.flatMap((r) => r.consumers), ...(floor ? [] : model.consumers)],
        }
      : room;

    return html`
      <ha-card class=${this._width > 0 && this._width < 400 ? "narrow" : ""} style=${colorVars(cfg.colors)}>
        <header>
          <div>
            ${cfg.title ? html`<h2>${cfg.title}</h2>` : nothing}
            <div class="path">${this._renderPath(model, home, floor, room)}</div>
          </div>
          ${this._renderBadges(cfg, model)}
        </header>
        ${this._renderSwitches(cfg)}
        ${this._renderHints()}
        ${this._renderSurplus()}
        ${this._showsTimeline
          ? renderTimeline(this._timelineContext(model, sel))
          : this._showsSankey
            ? this._sankey.render()
            : this._tree.render(this._treeContext(cfg, model, sel, home))}
        ${this._renderDay()}
        ${this._renderBudget()}
        ${this._compact || this._config?.options?.show_consumers === false ? nothing : this._renderDetail(detailRoom, listRemainder(model, allRooms ? floor : undefined, room), room ? nodeKey.room(room.id) : allRooms && floor ? nodeKey.floor(floor.id) : nodeKey.home)}
      </ha-card>
    `;
  }

  /** Self-sufficiency, self-consumption and costs, each only when it can be computed; they wrap on narrow cards. */
  private _renderBadges(cfg: EnergyCardConfig, model: EnergyModel): TemplateResult | typeof nothing {
    const own = cfg.options?.show_self_consumption !== false ? model.selfConsumption : null;
    const costs = this._renderCostBadge();
    const base = this._baseLoad();
    if (model.autarky === null && own === null && costs === nothing && base === undefined) return nothing;
    return html`<div class="badges">
      ${model.autarky !== null ? html`<div class="badge">${this._t("autarky")} ${Math.round(model.autarky * 100)} %</div>` : nothing}
      ${own !== null ? html`<div class="badge self">${this._t("self_consumption")} ${Math.round(own * 100)} %</div>` : nothing}
      ${costs}
      ${base !== undefined ? html`<div class="badge base" title=${this._t("base_load_tip")}>${this._t("base_load")} ${this._fmtAs("power", base)}</div>` : nothing}
    </div>`;
  }

  /**
   * "Kosten 3,84 € · Vergütung 1,20 €" for the shown period (power mode: today). The amount comes from the cost
   * statistics of Home Assistant when it keeps them, else from the hourly prices; the tooltip says what the
   * battery charged from the grid, when a price was missing and how the hourly calculation differs.
   */
  private _renderCostBadge(): TemplateResult | typeof nothing {
    const c = this._costs;
    if (!c) return nothing;
    const r = c.result;
    const approx = c.ha === undefined && r.approx;
    const feedIn = c.haFeedIn ?? r.feedIn;
    const savedHome = this._config?.options?.show_savings ? r.saved.get(nodeKey.home) : undefined;
    const text =
      `${this._t("costs")} ${approx ? "≈ " : ""}${this._money((c.ha ?? r.grid) + (c.fee?.value ?? 0))}` +
      (feedIn !== undefined ? ` · ${this._t("feed_in_pay")} ${this._money(feedIn)}` : "") +
      (savedHome !== undefined && savedHome >= 0.005 ? ` · ${this._t("saved")} ${this._money(savedHome)}` : "");
    const tips: string[] = [];
    if (c.fee) tips.push(this._t("costs_with_fee").replace("{0}", this._money(c.fee.value)));
    if (r.battery >= 0.005) tips.push(this._t("costs_battery").replace("{0}", this._money(r.battery)));
    if (approx) tips.push(this._t("costs_approx"));
    if (c.ha !== undefined && Math.abs(c.ha - r.grid) >= 0.01) tips.push(this._t("costs_ha").replace("{0}", this._money(r.grid)));
    return html`<div class="badge costs" title=${tips.join("\n") || nothing}>${text}</div>`;
  }

  /** The toggle at the end of a consumer's row; the click does not open the dialog of the row. */
  private _renderSwitch(entity: string | undefined, confirm: boolean): TemplateResult {
    if (!entity) return html`<span></span>`;
    const state = this._hass?.states[entity]?.state;
    const usable = state === "on" || state === "off";
    const flip = (e: Event) => {
      e.stopPropagation();
      if (usable) this._toggleSwitch(entity, confirm);
    };
    return html`<span class="switch ${state === "on" ? "on" : ""} ${usable ? "" : "off"}" role="switch" aria-checked=${state === "on"} aria-disabled=${!usable}
      aria-label=${this._hass?.states[entity]?.attributes.friendly_name ?? entity} title=${entity} tabindex="0"
      @click=${flip} @pointerdown=${(e: Event) => e.stopPropagation()} @keydown=${(e: KeyboardEvent) => (e.key === " " || e.key === "Enter" ? (e.preventDefault(), flip(e)) : undefined)}><i></i></span>`;
  }

  /** The "Unassigned" row of the list, or the warning that the children measure more than the meter. */
  private _renderRemainder(r: Remainder | undefined, second: boolean): TemplateResult | typeof nothing {
    if (!r || this._config?.options?.show_unassigned === false) return nothing;
    if (r.excess !== undefined) {
      const text = this._t(r.scope === "floor" ? "excess_rooms" : "excess_consumers").replace("{0}", this._fmt(r.excess));
      return html`<div class="row excess" style="cursor:default">
        <span class="name"><ha-icon icon=${"mdi:alert-outline"}></ha-icon> ${text}</span><span class="spacer"></span><span class="val"></span>${second ? html`<span></span>` : nothing}
      </div>`;
    }
    if (r.value < 1) return nothing;
    const name = r.scope === "home" ? this._t("unassigned") : this._t("unassigned_in").replace("{0}", r.name ?? "");
    return html`<div class="row" style="cursor:default">
      <span class="name">${name}</span><span class="spacer"></span>
      <span class="val">${this._fmt(r.value)}</span>${second ? html`<span></span>` : nothing}
    </div>`;
  }

  /** The ring, the legend and the hint "least grid power" for the shown node (options.show_origin). */
  private _renderOrigin(key: string): TemplateResult | typeof nothing {
    const o = this._origin?.nodes.get(key);
    if (!this._originOn || !o) return nothing;
    const kinds = ORIGIN_KINDS.filter((k) => o.share[k] >= 0.005);
    let at = 0;
    const stops = kinds.map((k) => {
      const from = at;
      at += o.share[k] * 100;
      return `${SOURCE_COLORS[k]} ${from.toFixed(2)}% ${at.toFixed(2)}%`;
    });
    const best = this._origin?.best;
    const pad = (h: number) => String(h % 24);
    return html`<div class="origin">
      <div class="origin-main">
        <span class="origin-ring" style=${`background:conic-gradient(from 0deg, ${stops.join(", ")})`} role="img" aria-label=${kinds.map((k) => `${this._t(`origin_${k}` as Key)} ${Math.round(o.share[k] * 100)} %`).join(", ")}></span>
        <div class="origin-legend">
          ${kinds.map((k) => html`<div><span style=${`color:${SOURCE_COLORS[k]}`}>●</span> ${this._t(`origin_${k}` as Key)} <b>${Math.round(o.share[k] * 100)} %</b> <span class="muted">${this._fmtAs("energy", o.wh[k])}</span></div>`)}
        </div>
      </div>
      ${best ? html`<div class="origin-best"><ha-icon icon=${"mdi:clock-outline"}></ha-icon><span>${this._t("origin_best").replace("{0}", pad(best.fromHour)).replace("{1}", pad(best.fromHour + BEST_HOURS)).replace("{2}", String(Math.round(best.gridShare * 100)))}</span></div>` : nothing}
    </div>`;
  }

  /** The bar of a consumer split by origin, as wide as `fraction` of the row (options.show_origin); undefined without a known origin. */
  private _originBar(entity: string, fraction: number): TemplateResult | undefined {
    const o = this._origin?.nodes.get(nodeKey.consumer(entity));
    if (!this._originOn || !o) return undefined;
    return html`<span class="bar origin"><div class="origin-strip" style=${`width:${Math.max(0, Math.min(1, fraction)) * 100}%`}>${ORIGIN_KINDS.filter((k) => o.share[k] > 0).map((k: OriginKind) => html`<i style=${`width:${o.share[k] * 100}%;background:${SOURCE_COLORS[k]}`}></i>`)}</div></span>`;
  }

  /** The base fee as its own line and the sum of the costs under the list (options.base_fee); only for the whole home. */
  private _renderBaseFee(): TemplateResult | typeof nothing {
    const c = this._costs;
    if (!c?.fee) return nothing;
    const f = c.fee;
    const energy = c.ha ?? c.result.grid;
    const tip = this._t(f.days === 1 ? "base_fee_tip_one" : "base_fee_tip").replace("{0}", this._money(f.amount)).replace("{1}", this._t(`fee_${f.interval}` as Key)).replace("{2}", String(f.days));
    return html`<div class="fee" role="group" aria-label=${this._t("base_fee")}>
      <div class="fee-row" title=${tip}><span>${this._t("base_fee")}<small>${tip}</small></span><b>${this._money(f.value)}</b></div>
      <div class="fee-sum"><span>${this._t("costs_energy")}</span><span>${this._money(energy)}</span><span>${this._t("costs_total")}</span><b>${this._money(energy + f.value)}</b></div>
    </div>`;
  }

  private _renderDetail(room: RoomNode | undefined, remainder: Remainder | undefined, originKey = nodeKey.home): TemplateResult {
    if (!room) {
      return html`<div class="detail empty">${this._t("no_rooms")}</div>`;
    }
    const onlyActive = this._config?.options?.only_active_consumers === true;
    const showIds = this._config?.options?.show_entity_ids !== false;
    const byCost = this._config?.options?.sort_by_cost === true && this._secondKind() === "cost";
    const costOf = (c: { entity: string }) => this._second.get(nodeKey.consumer(c.entity)) ?? 0;
    const sorted = [...listedConsumers(room.consumers, onlyActive)].sort((a, b) => (byCost ? costOf(b) - costOf(a) || b.watts - a.watts : b.watts - a.watts));
    const max = Math.max(1, ...sorted.map((c) => c.watts));
    const thresholds = this._thresholds;
    const second = this._secondKind() !== undefined;
    const standby = this._standby();
    const standbyWatts = this._config?.options?.standby_watts ?? 0;
    const switches = sorted.some((x) => !!x.switchEntity);
    return html`
      <div class="detail">
        <div class="detail-head">
          <span><ha-icon icon=${room.icon ?? "mdi:door"}></ha-icon> <b>${room.name}</b>
            <span class="muted"> · ${this._fmt(room.watts)}</span></span>
          <span class="muted">${onlyActive ? `${sorted.length} / ${room.consumers.length}` : room.consumers.length} ${this._t("consumers")}</span>
        </div>
        ${this._renderOrigin(originKey)}
        ${sorted.length === 0 && !(room.consumers.length === 0 && room.meter?.metered)
          ? html`<div class="empty">${this._t(room.consumers.length === 0 ? "no_consumers" : "no_active_consumers")}</div>`
          : nothing}
        <div class="list ${second ? "second" : ""} ${switches ? "switches" : ""}">
        ${sorted.map((c) => {
          const name = this._consumerName(c);
          const list = elementThresholds(c.thresholds, thresholds.consumer);
          const barColor = this._mode === "energy" ? undefined : thresholdColor(list, c.watts);
          const level = barColor ? Math.min(thresholdLevel(list, c.watts), MAX_LEVEL) : 0;
          const barWidth = barColor ? thresholdWidth(list, c.watts) : undefined;
          const b = this._bind(nodeKey.consumer(c.entity), c.actions, () => (c.noSensor ? undefined : this._moreInfo(c.entity)));
          return html`
            <button class="row ${c.valid || c.noPower ? "" : "warn"} ${c.noPower || (c.valid && isIdle(c.watts)) ? "idle" : ""}"
              @click=${() => b.click()} @pointerdown=${() => b.down()} @pointerup=${() => b.up()} @pointerleave=${() => b.up()} @pointercancel=${() => b.up()} @contextmenu=${(e: Event) => b.contextmenu(e)}>
              <span class="name">${name}${standby.has(c.entity) ? html` <ha-icon class="standby" icon="mdi:infinity" title=${this._t("runs_always").replace("{0}", this._fmtAs("power", standbyWatts))}></ha-icon>` : nothing}${c.noSensor || c.noEnergy || c.noPower || showIds ? html`<small>${c.noSensor ? this._t("no_sensor") : c.noEnergy ? this._t("no_energy") : c.noPower ? this._t("no_power") : c.entity}</small>` : nothing}</span>
              ${this._originBar(c.entity, c.watts / max) ?? html`<span class="bar" style=${styleMap({ "--level": String(level), ...(barWidth !== undefined ? { "--bar-h": `${barWidth}px` } : {}) })}><div style=${styleMap({ width: `${(c.watts / max) * 100}%`, background: barColor })}></div></span>`}
              <span class="val">${c.valid ? this._fmt(c.watts) : "–"}</span>
              ${second ? html`<span class="val2" title=${this._secondTitle(nodeKey.consumer(c.entity)) ?? nothing}>${this._secondLabel(nodeKey.consumer(c.entity)) ?? ""}</span>` : nothing}
              ${switches ? this._renderSwitch(c.switchEntity, c.confirmSwitch === true) : nothing}
            </button>
          `;
        })}
        ${this._renderRemainder(remainder, second)}
        </div>
        ${originKey === nodeKey.home ? this._renderBaseFee() : nothing}
      </div>
    `;
  }
}

declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
  }
}
logBannerOnce(__VERSION__, window as Window & BannerTarget);
defineOnce("detailed-energy-card", DetailedEnergyCard);
window.customCards ??= [];
registerCardOnce(window.customCards, {
  type: "detailed-energy-card",
  name: "Detailed Energy Card",
  description: localize(typeof navigator === "undefined" ? undefined : navigator.language, "picker_description"),
  preview: true,
});
