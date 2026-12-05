import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OverflowMenu from "./OverflowMenu";

describe("OverflowMenu", () => {
  it("renders nothing when items array is empty", () => {
    const { container } = render(<OverflowMenu label="Post actions" items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("opens on click, supports keyboard navigation, invokes callbacks, and closes on Escape", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <OverflowMenu
        label="Post actions"
        items={[
          { id: "edit", label: "Edit", onSelect: onEdit },
          { id: "delete", label: "Delete", destructive: true, onSelect: onDelete },
        ]}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Post actions" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const editItem = screen.getByRole("menuitem", { name: "Edit" });
    const deleteItem = screen.getByRole("menuitem", { name: "Delete" });
    expect(editItem).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(deleteItem).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
