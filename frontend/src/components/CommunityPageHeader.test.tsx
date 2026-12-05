import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CommunityPageHeader from "./CommunityPageHeader";

describe("CommunityPageHeader", () => {
  it("renders the title as the page h1 with its subtitle and action", () => {
    render(<CommunityPageHeader title="Groups" subtitle="Find groups." action={<button>Create group</button>} />);

    expect(screen.getByRole("heading", { level: 1, name: "Groups" })).toBeInTheDocument();
    expect(screen.getByText("Find groups.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create group" })).toBeInTheDocument();
  });

  it("keeps the action slot when there is no action, so titles measure the same on every page", () => {
    const { container } = render(<CommunityPageHeader title="Feed" />);

    expect(container.querySelector(".community-page-header__action")).toBeEmptyDOMElement();
    expect(container.querySelector("p")).toBeNull();
  });
});
