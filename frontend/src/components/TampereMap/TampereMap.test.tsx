import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import TampereMap from "./TampereMap";

describe("TampereMap", () => {
  test("renders iframe with correct src", () => {
    render(
      <TampereMap
        options={[]}
        selectedHousingId={null}
        onSelectHousing={() => {}}
      />,
    );
    const iframe = screen.getByTitle(/location map/i);
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute("src", "/tampere-map/index.html");
  });

  test("renders without crash when options is empty", () => {
    const { container } = render(
      <TampereMap
        options={[]}
        selectedHousingId={null}
        onSelectHousing={() => {}}
      />,
    );
    expect(container.querySelector(".tampere-map")).toBeInTheDocument();
  });
});
