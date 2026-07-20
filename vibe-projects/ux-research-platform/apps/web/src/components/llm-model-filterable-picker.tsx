"use client";

import { ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent
} from "react";
import type { LlmCatalogEntry } from "@ai/llm-model-catalog";
import { LlmModelSelectOptions } from "@web/components/llm-model-select-options";
import {
  groupLlmCatalogModelsForSelect,
  normalizeModelPickerEntries
} from "@web/lib/llm-catalog-select-groups";
import { cn } from "@web/lib/utils";

type PickerModel = {
  id: string;
  label: string;
  providerKind?: LlmCatalogEntry["providerKind"];
  recommended?: boolean;
};

const PROVIDER_FILTER_ALIASES: Partial<
  Record<NonNullable<PickerModel["providerKind"]>, string[]>
> = {
  ollama: ["ollama", "local"],
  openai_compatible: ["openai", "lm studio", "lmstudio", "vllm"],
  groq: ["groq"],
  google: ["google", "gemini"],
  curated: ["curated", "default", "defaults"]
};

function filterModelsInternal(models: PickerModel[], query: string): PickerModel[] {
  const t = query.trim().toLowerCase();
  if (!t) return models;
  return models.filter(m => {
    if (m.id.toLowerCase().includes(t) || m.label.toLowerCase().includes(t)) {
      return true;
    }
    const pk = m.providerKind;
    if (pk && pk.toLowerCase().includes(t)) return true;
    const aliases = pk ? PROVIDER_FILTER_ALIASES[pk] : undefined;
    if (aliases?.some(a => a.includes(t) || t.includes(a))) return true;
    return false;
  });
}

function displayLabel(models: PickerModel[], id: string): string {
  const m = models.find(x => x.id === id);
  return (m?.label || m?.id || id).trim() || id;
}

function buildGroupedPickerRows(
  models: PickerModel[],
  inputText: string,
  selectedId: string,
  /** When true, input that still matches the selected label counts as empty query (browse all). */
  browseMode: boolean
): { groups: ReturnType<typeof groupLlmCatalogModelsForSelect>; flat: PickerModel[] } {
  const listQuery =
    browseMode && inputText === displayLabel(models, selectedId) ? "" : inputText;
  const filtered = filterModelsInternal(models, listQuery);
  const groups = groupLlmCatalogModelsForSelect(normalizeModelPickerEntries(filtered));
  const flat = groups.flatMap(g => g.items);
  return { groups, flat };
}

type Common = {
  models: PickerModel[];
  /** When false, only a native `<select>` is rendered. */
  filterable?: boolean;
  /** Placement of the filterable dropdown menu relative to the input. */
  dropdownPlacement?: "above" | "below";
  /** Applied to the combobox input (or native `<select>`). */
  selectClassName?: string;
  /** Extra classes for the combobox input (merged with `selectClassName`). */
  filterInputClassName?: string;
  containerClassName?: string;
  filterPlaceholder?: string;
  /**
   * When set, the menu lists these model ids first (up to 3) under “Recently used”
   * until the user chooses “Show all models”.
   */
  recentModelIds?: string[];
};

type Controlled = Common & {
  value: string;
  onChange: (modelId: string) => void;
  name?: undefined;
  defaultValue?: undefined;
};

type Form = Common & {
  name: string;
  defaultValue: string;
  value?: undefined;
  onChange?: undefined;
};

function isControlled(props: Controlled | Form): props is Controlled {
  return "value" in props && typeof (props as Controlled).onChange === "function";
}

function LlmModelCombobox(
  props: (Controlled | Form) & {
    filterable: true;
    dropdownPlacement?: "above" | "below";
    selectClassName?: string;
    filterInputClassName?: string;
    containerClassName?: string;
    filterPlaceholder?: string;
    recentModelIds?: string[];
  }
) {
  const {
    models,
    selectClassName,
    filterInputClassName,
    containerClassName,
    filterPlaceholder,
    dropdownPlacement = "below",
    recentModelIds
  } = props;

  const controlled = isControlled(props);
  const [formValue, setFormValue] = useState<string>(() =>
    controlled ? props.value : (props as Form).defaultValue
  );
  const selectedId = controlled ? props.value : formValue;

  const setSelectedId = (id: string) => {
    if (controlled) {
      props.onChange(id);
    } else {
      setFormValue(id);
    }
  };

  const [open, setOpen] = useState(false);
  const [showFullCatalog, setShowFullCatalog] = useState(false);
  const [inputText, setInputText] = useState(() => displayLabel(models, selectedId));
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const prevSelectedRef = useRef(selectedId);

  useEffect(() => {
    if (prevSelectedRef.current !== selectedId) {
      prevSelectedRef.current = selectedId;
      setInputText(displayLabel(models, selectedId));
    }
  }, [selectedId, models]);

  const { groups, flat } = useMemo(() => {
    const isSearchActive =
      open &&
      inputText.trim() !== "" &&
      inputText !== displayLabel(models, selectedId);
    const useRecentBrowse =
      recentModelIds !== undefined && !showFullCatalog && !isSearchActive;
    if (!useRecentBrowse) {
      return buildGroupedPickerRows(models, inputText, selectedId, open);
    }
    const recent = (recentModelIds ?? [])
      .map(id => models.find(x => x.id === id))
      .filter((x): x is PickerModel => Boolean(x))
      .slice(0, 3);
    return {
      groups: [{ groupLabel: "Recently used", items: recent }],
      flat: recent
    };
  }, [models, inputText, selectedId, open, showFullCatalog, recentModelIds]);

  useEffect(() => {
    if (highlight >= flat.length) setHighlight(Math.max(0, flat.length - 1));
  }, [flat.length, highlight]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      setShowFullCatalog(false);
      setInputText(displayLabel(models, selectedId));
      setHighlight(0);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, models, selectedId]);

  function pick(id: string) {
    setSelectedId(id);
    setInputText(displayLabel(models, id));
    setOpen(false);
    setShowFullCatalog(false);
    setHighlight(0);
    inputRef.current?.blur();
  }

  function onInputKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setShowFullCatalog(false);
      setInputText(displayLabel(models, selectedId));
      setHighlight(0);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setInputText("");
        setOpen(true);
        const { flat: fl } = buildGroupedPickerRows(models, "", selectedId, false);
        const i = fl.findIndex(x => x.id === selectedId);
        setHighlight(i >= 0 ? i : 0);
        return;
      }
      if (
        flat.length === 0 &&
        recentModelIds !== undefined &&
        !showFullCatalog
      ) {
        setShowFullCatalog(true);
        setHighlight(0);
        return;
      }
      setHighlight(h => (flat.length === 0 ? 0 : Math.min(flat.length - 1, h + 1)));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setInputText("");
        setOpen(true);
        const { flat: fl } = buildGroupedPickerRows(models, "", selectedId, false);
        const i = fl.findIndex(x => x.id === selectedId);
        setHighlight(i >= 0 ? i : 0);
        return;
      }
      setHighlight(h => (flat.length === 0 ? 0 : Math.max(0, h - 1)));
      return;
    }
    if (e.key === "Enter") {
      if (open) {
        if (flat[highlight]) {
          e.preventDefault();
          pick(flat[highlight]!.id);
        } else if (
          recentModelIds !== undefined &&
          !showFullCatalog &&
          flat.length === 0
        ) {
          e.preventDefault();
          setShowFullCatalog(true);
          setHighlight(0);
        }
      }
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      setShowFullCatalog(false);
      setInputText(displayLabel(models, selectedId));
    }
  }

  const activeId =
    flat[highlight] && open ? `${listId}-opt-${flat[highlight]!.id}` : undefined;

  return (
    <div ref={rootRef} className={cn("relative min-w-0", containerClassName)}>
      {!controlled ? (
        <input type="hidden" name={(props as Form).name} value={selectedId} readOnly />
      ) : null}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listId}
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          placeholder={filterPlaceholder ?? "Search models…"}
          aria-label={`Selected model: ${displayLabel(models, selectedId)}`}
          value={inputText}
          onChange={e => {
            setInputText(e.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onFocus={() => {
            setInputText("");
            setShowFullCatalog(false);
            setOpen(true);
            const { flat: fl } =
              recentModelIds !== undefined
                ? (() => {
                    const recent = (recentModelIds ?? [])
                      .map(id => models.find(x => x.id === id))
                      .filter((x): x is PickerModel => Boolean(x))
                      .slice(0, 3);
                    return { flat: recent };
                  })()
                : buildGroupedPickerRows(models, "", selectedId, false);
            const i = fl.findIndex(x => x.id === selectedId);
            setHighlight(i >= 0 ? i : 0);
          }}
          onKeyDown={onInputKeyDown}
          className={cn(
            "w-full rounded-lg border border-border/50 bg-input-fill py-1 pl-2 pr-8 text-[11px] text-foreground outline-none transition-colors",
            "focus-visible:bg-surface-bright focus-visible:ring-2 focus-visible:ring-primary/20",
            "placeholder:text-muted-foreground",
            selectClassName,
            filterInputClassName
          )}
        />
        <span
          className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        >
          <ChevronDown className="size-3.5 opacity-80" strokeWidth={2} />
        </span>
      </div>

      {open && (
        <div
          id={listId}
          role="listbox"
          className={cn(
            "absolute left-0 z-50 max-h-[min(18rem,calc(100vh-10rem))] w-full overflow-y-auto overflow-x-hidden rounded-lg",
            dropdownPlacement === "above"
              ? "bottom-full mb-1"
              : "top-full mt-1",
            "border border-border/40 bg-popover/90 py-1 shadow-lg backdrop-blur-md"
          )}
        >
          {flat.length === 0 && !(recentModelIds !== undefined && !showFullCatalog) ? (
            <div className="px-2 py-2 text-xs text-muted-foreground">No matching models</div>
          ) : (
            <>
              {groups.map(g => (
                <div key={g.groupLabel}>
                  <div className="bg-popover/95 px-2 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {g.groupLabel}
                  </div>
                  <ul className="pb-1" role="presentation">
                    {g.items.map(m => {
                      const idx = flat.findIndex(x => x.id === m.id);
                      const hi = idx === highlight;
                      const sel = m.id === selectedId;
                      return (
                        <li
                          key={m.id}
                          id={`${listId}-opt-${m.id}`}
                          role="option"
                          aria-selected={sel}
                          className={cn(
                            "cursor-pointer px-2 py-1.5 text-xs text-foreground",
                            hi && "bg-muted/80",
                            sel && "font-medium text-foreground"
                          )}
                          onMouseEnter={() => setHighlight(idx)}
                          onMouseDown={e => {
                            e.preventDefault();
                            pick(m.id);
                          }}
                        >
                          {m.recommended ? `${m.label} · Recommended` : m.label}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {recentModelIds !== undefined && !showFullCatalog ? (
                <div className="border-t border-border/40 px-2 py-2">
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-1.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                    onMouseDown={e => {
                      // Avoid losing the combobox mid-gesture; keep this pointer event from reaching `li` handlers.
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={e => {
                      e.preventDefault();
                      e.stopPropagation();
                      // Expand on `click`, not `mousedown`: updating during mousedown unmounts this button
                      // while the pointer is still down, so the browser can retarget mouseup/click to the
                      // first `li` and trigger `pick`, which closes the menu and selects the wrong model.
                      setShowFullCatalog(true);
                      setHighlight(0);
                    }}
                  >
                    Show all models
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function LlmModelFilterablePicker(props: (Controlled | Form) & { recentModelIds?: string[] }) {
  const {
    models,
    filterable = true,
    selectClassName,
    containerClassName,
    dropdownPlacement,
    recentModelIds,
    ...comboboxRest
  } = props;

  const selectProps = isControlled(props)
    ? (() => {
        const { value, onChange } = props;
        return {
          value,
          onChange: (e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)
        };
      })()
    : {
        name: (props as Form).name,
        defaultValue: (props as Form).defaultValue
      };

  const selectEl = (
    <select className={selectClassName} {...selectProps}>
      <LlmModelSelectOptions models={models} />
    </select>
  );

  if (!filterable) {
    return <div className={containerClassName}>{selectEl}</div>;
  }

  return (
    <LlmModelCombobox
      {...(comboboxRest as Controlled | Form)}
      models={models}
      selectClassName={selectClassName}
      containerClassName={containerClassName}
      filterable
      dropdownPlacement={dropdownPlacement}
      recentModelIds={recentModelIds}
    />
  );
}
