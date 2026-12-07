import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Phase2WorkspaceShell } from "./Phase2WorkspaceShell";

describe("Phase2WorkspaceShell", () => {
  it("accepts valid PNG files and rejects spoofed files via magic-byte validation", async () => {
    render(
      <Phase2WorkspaceShell
        title="Image Tools"
        subtitle="Test workspace"
        acceptedKinds={["image"]}
        acceptedFormatsLabel="PNG, JPG"
        acceptAttribute="image/png,image/jpeg"
        plannedPhaseLabel="Phase 03"
        plannedCapabilities={["Convert PNG to WebP"]}
      />
    );

    const input = screen.getByLabelText("Select media files from your device") as HTMLInputElement;

    const validPng = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])],
      "valid.png",
      { type: "image/png" }
    );
    const spoofedPng = new File(["plain text payload"], "fake.png", {
      type: "image/png",
    });

    fireEvent.change(input, { target: { files: [validPng, spoofedPng] } });

    await waitFor(() => {
      expect(screen.getByText("valid.png")).toBeInTheDocument();
      expect(
        screen.getByText(/1 file was rejected during client-side signature verification/i)
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /clear/i }));
    await waitFor(() => {
      expect(screen.queryByText("valid.png")).not.toBeInTheDocument();
    });
  });
});
