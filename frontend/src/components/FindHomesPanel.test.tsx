import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { destinations } from "../data/destinations";
import { TAMPERE_PLACES } from "../data/tamperePlaces";
import { DEFAULT_NEARBY_RADIUS } from "../lib/housing";
import FindHomesPanel, {
  type ActiveFilterChip,
  type FindHomesPanelProps,
} from "./FindHomesPanel";

function createProps(
  overrides: Partial<FindHomesPanelProps> = {},
): FindHomesPanelProps {
  return {
    location: "",
    destinationId: "",
    budget: "",
    minimumBedrooms: "",
    maximumUtilities: "",
    housingType: "",
    maxCommuteMinutes: "",
    preferredCategories: [],
    nearbyRadius: DEFAULT_NEARBY_RADIUS,
    destinations,
    placeSuggestions: TAMPERE_PLACES,
    submitting: false,
    errorMessage: "",
    liveMatchCount: 12,
    activeChips: [],
    onLocationChange: vi.fn(),
    onDestinationChange: vi.fn(),
    onBudgetChange: vi.fn(),
    onMinimumBedroomsChange: vi.fn(),
    onMaximumUtilitiesChange: vi.fn(),
    onHousingTypeChange: vi.fn(),
    onMaxCommuteChange: vi.fn(),
    onTogglePreference: vi.fn(),
    onRadiusChange: vi.fn(),
    onRemoveFilter: vi.fn(),
    onClearAll: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  };
}

describe("FindHomesPanel", () => {
  it("renders all 5 bedroom options and calls onMinimumBedroomsChange via click and keyboard", async () => {
    const onMinimumBedroomsChange = vi.fn();
    const user = userEvent.setup();
    render(
      <FindHomesPanel
        {...createProps({ minimumBedrooms: "", onMinimumBedroomsChange })}
      />,
    );

    const radiogroup = screen.getByRole("radiogroup", { name: "Bedrooms" });
    const radios = within(radiogroup).getAllByRole("radio");
    expect(radios).toHaveLength(5);

    const anyRadio = within(radiogroup).getByRole("radio", { name: "Any" });
    const oneRadio = within(radiogroup).getByRole("radio", { name: "1" });
    const twoPlusRadio = within(radiogroup).getByRole("radio", { name: "2+" });
    const threePlusRadio = within(radiogroup).getByRole("radio", {
      name: "3+",
    });
    const fourPlusRadio = within(radiogroup).getByRole("radio", { name: "4+" });

    expect(anyRadio).toBeChecked();
    expect(oneRadio).not.toBeChecked();
    expect(twoPlusRadio).not.toBeChecked();
    expect(threePlusRadio).not.toBeChecked();
    expect(fourPlusRadio).not.toBeChecked();

    await user.click(twoPlusRadio);
    expect(onMinimumBedroomsChange).toHaveBeenCalledWith("2");

    anyRadio.focus();
    await user.keyboard("{ArrowRight}");
    expect(onMinimumBedroomsChange).toHaveBeenCalledWith("1");
  });

  it("renders amenity toggle chips with aria-pressed and calls onTogglePreference", async () => {
    const onTogglePreference = vi.fn();
    const user = userEvent.setup();
    render(
      <FindHomesPanel
        {...createProps({
          preferredCategories: ["transport"],
          onTogglePreference,
        })}
      />,
    );

    const transportBtn = screen.getByRole("button", {
      name: "Public transport",
    });
    const groceryBtn = screen.getByRole("button", { name: "Grocery stores" });

    expect(transportBtn).toHaveAttribute("aria-pressed", "true");
    expect(groceryBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(groceryBtn);
    expect(onTogglePreference).toHaveBeenCalledWith("grocery");

    await user.click(transportBtn);
    expect(onTogglePreference).toHaveBeenCalledWith("transport");
  });

  it("opens More filters popover, shows badge count, edits fields, and closes on Escape restoring focus", async () => {
    const onHousingTypeChange = vi.fn();
    const onMaximumUtilitiesChange = vi.fn();
    const onMaxCommuteChange = vi.fn();
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <FindHomesPanel
        {...createProps({
          destinationId: "tuni-city-centre",
          housingType: "studio",
          maximumUtilities: "120",
          maxCommuteMinutes: "30",
          onHousingTypeChange,
          onMaximumUtilitiesChange,
          onMaxCommuteChange,
          onSubmit,
        })}
      />,
    );

    const trigger = screen.getByRole("button", { name: /More filters/i });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(within(trigger).getByText("3")).toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const popover = screen.getByRole("dialog", { name: "More filters" });
    const housingTypeSelect = within(popover).getByLabelText("Housing type");
    const utilitiesInput = within(popover).getByLabelText(
      "Max utilities (€ / mo)",
    );
    const maxCommuteSelect = within(popover).getByLabelText(
      "Max commute (transit)",
    );

    expect(housingTypeSelect).toHaveFocus();
    expect(maxCommuteSelect).not.toBeDisabled();

    await user.selectOptions(housingTypeSelect, "private_apartment");
    expect(onHousingTypeChange).toHaveBeenCalledWith("private_apartment");

    await user.clear(utilitiesInput);
    await user.type(utilitiesInput, "90");
    expect(onMaximumUtilitiesChange).toHaveBeenCalled();

    await user.selectOptions(maxCommuteSelect, "15");
    expect(onMaxCommuteChange).toHaveBeenCalledWith("15");

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "More filters" }),
    ).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Reopen and click Apply -> closes and returns focus to More filters trigger
    await user.click(trigger);
    await user.click(
      within(screen.getByRole("dialog", { name: "More filters" })).getByRole(
        "button",
        { name: "Apply" },
      ),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("dialog", { name: "More filters" }),
    ).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("disables Max commute in More filters when no destination is selected", async () => {
    const user = userEvent.setup();
    render(<FindHomesPanel {...createProps({ destinationId: "" })} />);

    await user.click(screen.getByRole("button", { name: /More filters/i }));
    const popover = screen.getByRole("dialog", { name: "More filters" });

    expect(
      within(popover).getByLabelText("Max commute (transit)"),
    ).toBeDisabled();
    expect(
      within(popover).getByText("Select a destination first"),
    ).toBeInTheDocument();
  });

  it("renders active filter chips with individual remove buttons and Clear all", async () => {
    const onRemoveFilter = vi.fn();
    const onClearAll = vi.fn();
    const user = userEvent.setup();
    const activeChips: ActiveFilterChip[] = [
      { key: "budget", label: "Max €900/mo" },
      { key: "amenity:transport", label: "Public transport" },
    ];

    render(
      <FindHomesPanel
        {...createProps({ activeChips, onRemoveFilter, onClearAll })}
      />,
    );

    expect(screen.getByText("Max €900/mo")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove Max €900/mo filter" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Remove Max €900/mo filter" }),
    );
    expect(onRemoveFilter).toHaveBeenCalledWith("budget");

    await user.click(
      screen.getByRole("button", { name: "Remove Public transport filter" }),
    );
    expect(onRemoveFilter).toHaveBeenCalledWith("amenity:transport");

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it("opens mobile Filters bottom sheet, submits on Show N homes, and closes on Escape restoring focus", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <FindHomesPanel
        {...createProps({
          budget: "850",
          preferredCategories: ["grocery"],
          liveMatchCount: 7,
          onSubmit,
        })}
      />,
    );

    const mobileTrigger = screen.getByRole("button", { name: "Filters (2)" });
    await user.click(mobileTrigger);

    const dialog = screen.getByRole("dialog", { name: "Filters" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.body.style.overflow).toBe("hidden");

    const showBtn = within(dialog).getByRole("button", {
      name: "Show 7 homes",
    });
    await user.click(showBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("dialog", { name: "Filters" }),
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(mobileTrigger).toHaveFocus();

    // Reopen and close with Escape -> restores focus to trigger
    await user.click(mobileTrigger);
    expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Filters" }),
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(mobileTrigger).toHaveFocus();
  });

  it("submits via the single Search button and navigates Where suggestions with keyboard", async () => {
    const onLocationChange = vi.fn();
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <FindHomesPanel
        {...createProps({
          location: "Her",
          onLocationChange,
          onSubmit,
        })}
      />,
    );

    const whereInput = screen.getByRole("combobox", { name: "Where" });
    await user.click(whereInput);
    expect(screen.getByRole("option", { name: "Hervanta" })).toBeInTheDocument();

    await user.keyboard("{ArrowDown}{Enter}");
    expect(onLocationChange).toHaveBeenCalledWith("Hervanta");
    expect(onSubmit).not.toHaveBeenCalled();

    const searchBtn = screen.getByRole("button", { name: "Search" });
    await user.click(searchBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("wraps Tab and Shift+Tab inside More filters popover and mobile bottom sheet, and makes background inert when sheet is open", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <FindHomesPanel
        {...createProps({
          destinationId: "tamk-main",
          liveMatchCount: null,
        })}
      />,
    );

    // More filters popover Tab wrap
    const moreTrigger = screen.getByRole("button", { name: /More filters/i });
    await user.click(moreTrigger);
    const popover = screen.getByRole("dialog", { name: "More filters" });
    const housingTypeSelect = within(popover).getByLabelText("Housing type");
    const applyBtn = within(popover).getByRole("button", { name: "Apply" });
    expect(housingTypeSelect).toHaveFocus();

    await user.tab({ shift: true });
    expect(applyBtn).toHaveFocus();

    await user.tab();
    expect(housingTypeSelect).toHaveFocus();

    await user.keyboard("{Escape}");

    // Mobile sheet: portal + inert on background container + Tab wrap + honest fallback label
    const mobileTrigger = screen.getByRole("button", { name: /^Filters/ });
    await user.click(mobileTrigger);

    const sheet = screen.getByRole("dialog", { name: "Filters" });
    expect(container).toHaveAttribute("inert");
    expect(container).toHaveAttribute("aria-hidden", "true");

    const clearBtn = within(sheet).getByRole("button", { name: "Clear all" });
    const showBtn = within(sheet).getByRole("button", {
      name: "Show matching homes",
    });
    expect(clearBtn).toHaveFocus();

    await user.tab({ shift: true });
    expect(showBtn).toHaveFocus();

    await user.tab();
    expect(clearBtn).toHaveFocus();

    await user.click(showBtn);
    expect(container).not.toHaveAttribute("inert");
    expect(container).not.toHaveAttribute("aria-hidden");
    expect(mobileTrigger).toHaveFocus();
  });

  it("keeps Search clickable while submitting and accepts non-multiple-of-10 euro budgets", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <FindHomesPanel
        {...createProps({
          budget: "855",
          submitting: true,
          onSubmit,
        })}
      />,
    );

    const searchBtn = screen.getByRole("button", { name: "Searching…" });
    expect(searchBtn).toBeEnabled();
    expect(searchBtn).toHaveAttribute("aria-busy", "true");

    await user.click(searchBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("blocks negative budget consistently on Search and mobile sheet Show homes", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(
      <FindHomesPanel
        {...createProps({
          budget: "-50",
          onSubmit,
        })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Max per month must be €0 or higher.",
    );

    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    const sheet = screen.getByRole("dialog", { name: "Filters" });
    await user.click(
      within(sheet).getByRole("button", { name: "Show 12 homes" }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(within(sheet).getByRole("alert")).toHaveTextContent(
      "Max per month must be €0 or higher.",
    );
  });
});
