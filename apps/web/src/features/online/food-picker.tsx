"use client";

import { useState, type ChangeEvent } from "react";
import { normalizeFoodSearch, OTHER_FOOD_OPTION, type FoodOption } from "./food-catalog";
import { stageAnswerName } from "./survey-flow";

export interface FoodPickerCopy {
  readonly search: string;
  readonly searchHint: string;
  readonly categories: string;
  readonly allFoods: string;
  readonly selected: string;
  readonly remove: string;
  readonly otherAvoid: string;
  readonly excludeHelp: string;
  readonly favoritesHelp: string;
  readonly noResults: string;
}

interface FoodPickerProps {
  readonly question: "foods" | "avoid";
  readonly options: readonly FoodOption[];
  readonly initial: readonly string[];
  readonly copy: FoodPickerCopy;
}

interface SearchProps {
  readonly categories: readonly string[];
  readonly category: string;
  readonly search: string;
  readonly copy: FoodPickerCopy;
  readonly setCategory: (value: string) => void;
  readonly onSearch: (event: ChangeEvent<HTMLInputElement>) => void;
}

function FoodSearch({ categories, category, search, copy, setCategory, onSearch }: SearchProps) {
  return (
    <>
      <label className="azm-food-search">
        <span>{copy.search}</span>
        <input type="search" value={search} onChange={onSearch} placeholder={copy.searchHint} />
      </label>
      <div className="azm-food-filters" role="group" aria-label={copy.categories}>
        <button
          type="button"
          aria-pressed={category === ""}
          onClick={() => {
            setCategory("");
          }}
        >
          {copy.allFoods}
        </button>
        {categories.map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={category === label}
            onClick={() => {
              setCategory(label);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

function FoodChoice({
  option,
  checked,
  name,
  toggle,
}: {
  readonly option: FoodOption;
  readonly checked: boolean;
  readonly name: string;
  readonly toggle: (value: string) => void;
}) {
  return (
    <label className="azm-food-option">
      <input
        type="checkbox"
        name={name}
        value={option.value}
        aria-label={option.label}
        checked={checked}
        onChange={() => {
          toggle(option.value);
        }}
      />
      <span className="azm-food-option-copy">
        <span>{option.label}</span>
        <small>{option.category}</small>
      </span>
      <span className="azm-food-mark" aria-hidden="true" />
    </label>
  );
}

function ChosenFoods({
  values,
  labels,
  copy,
  toggle,
}: {
  readonly values: readonly string[];
  readonly labels: ReadonlyMap<string, string>;
  readonly copy: FoodPickerCopy;
  readonly toggle: (value: string) => void;
}) {
  return (
    <div className="azm-food-selected">
      <p role="status">
        <strong>{copy.selected}</strong> <b>{values.length}</b>
      </p>
      {values.length > 0 && (
        <ul>
          {values.map((value) => {
            const label = labels.get(value) ?? value;
            return (
              <li key={value}>
                <button
                  type="button"
                  onClick={() => {
                    toggle(value);
                  }}
                  aria-label={`${copy.remove} ${label}`}
                >
                  <span>{label}</span>
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function useFoodSelection(initial: readonly string[]) {
  const [values, setValues] = useState(initial);
  function toggle(value: string) {
    setValues((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  }

  return { values, toggle };
}

export function FoodPicker({ question, options, initial, copy }: FoodPickerProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const { values, toggle } = useFoodSelection(initial);
  const excluding = question === "avoid";
  const name = stageAnswerName(question);
  const other = { ...OTHER_FOOD_OPTION, label: copy.otherAvoid };
  const foods = options.filter(({ value }) => value !== other.value);
  const categories = [...new Set(foods.map(({ category: label }) => label))];
  const searchKey = normalizeFoodSearch(search.trim());
  const visible = foods.filter(
    (option) =>
      (!category || option.category === category) && option.searchText.includes(searchKey),
  );
  const visibleValues = new Set((excluding ? [...visible, other] : visible).map((o) => o.value));
  const labels = new Map([...foods, other].map(({ value, label }) => [value, label]));
  function onSearch(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.currentTarget.value);
    setCategory("");
  }

  return (
    <div className="azm-food-picker">
      <p>{excluding ? copy.excludeHelp : copy.favoritesHelp}</p>
      <FoodSearch
        categories={categories}
        category={category}
        search={search}
        copy={copy}
        setCategory={setCategory}
        onSearch={onSearch}
      />
      <div className="azm-food-grid">
        {visible.map((option) => (
          <FoodChoice
            key={option.value}
            option={option}
            checked={values.includes(option.value)}
            name={name}
            toggle={toggle}
          />
        ))}
        {visible.length === 0 && <p role="status">{copy.noResults}</p>}
      </div>
      {excluding && (
        <FoodChoice
          option={other}
          checked={values.includes(other.value)}
          name={name}
          toggle={toggle}
        />
      )}
      {values
        .filter((value) => !visibleValues.has(value))
        .map((value) => (
          <input key={value} type="hidden" name={name} value={value} />
        ))}
      <ChosenFoods values={values} labels={labels} copy={copy} toggle={toggle} />
    </div>
  );
}
