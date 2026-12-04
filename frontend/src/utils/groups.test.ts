import { describe, expect, it } from "vitest";
import { collectGroupPaths, groupName, parentGroupPath, resolveGroupPaths } from "./groups";
import type { Group } from "../../../shared/types";

const group = (id: string, name: string, parentId?: string): Group => ({ id, name, parentId, hostCount: 0 });

describe("resolveGroupPaths", () => {
  it("builds nested paths from parents", () => {
    const paths = resolveGroupPaths([group("a", "Clients"), group("b", "Production", "a")]);
    expect(paths.get("a")).toBe("Clients");
    expect(paths.get("b")).toBe("Clients/Production");
  });
  it("tolerates a cyclic parent without hanging", () => {
    const paths = resolveGroupPaths([group("a", "A", "b"), group("b", "B", "a")]);
    expect(paths.get("a")).toBeTypeOf("string");
    expect(paths.get("b")).toBeTypeOf("string");
  });
});

describe("collectGroupPaths", () => {
  it("expands host group paths and declared groups", () => {
    const paths = collectGroupPaths([group("a", "Clients")], ["Clients/Production/EU", undefined]);
    expect(paths).toEqual(["Clients", "Clients/Production", "Clients/Production/EU"]);
  });
});

describe("path helpers", () => {
  it("splits and joins paths", () => {
    expect(parentGroupPath("Clients/Production")).toBe("Clients");
    expect(parentGroupPath("Root")).toBe("");
    expect(groupName("Clients/Production/EU")).toBe("EU");
  });
});
