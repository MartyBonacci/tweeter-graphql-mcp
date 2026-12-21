import { expect, it } from "vitest";

import { connectClient, stubServices } from "./connect";

// Decision D18: a tool's description and its input schema must agree on
// every limit. The test reads both the way an MCP client sees them, from the
// tool listing, so it checks what a model is actually told.

type JsonSchemaField = {
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
};

/** "<min> to <max>" for each input field that has both a lower and an upper limit. */
function fieldRanges(properties: Record<string, JsonSchemaField>): string[] {
  return Object.values(properties).flatMap((field) => [
    ...(field.minLength !== undefined && field.maxLength !== undefined
      ? [`${field.minLength} to ${field.maxLength}`]
      : []),
    ...(field.minimum !== undefined && field.maximum !== undefined
      ? [`${field.minimum} to ${field.maximum}`]
      : []),
  ]);
}

/** Every "<number> to <number>" range a description states. */
function describedRanges(description: string): string[] {
  return [...description.matchAll(/\b(\d+) to (\d+)\b/g)].map(([range]) => range);
}

it("each tool's description and its input schema agree on every limit", async () => {
  const client = await connectClient({ services: stubServices() });
  const { tools } = await client.listTools();

  expect(tools.map((tool) => tool.name).sort()).toEqual(["get_feed", "get_profile", "post_tweet"]);

  for (const tool of tools) {
    const description = tool.description ?? "";
    const properties = (tool.inputSchema.properties ?? {}) as Record<string, JsonSchemaField>;
    const schemaRanges = fieldRanges(properties);
    const context = `${tool.name}: "${description}"`;

    // Every limit in the schema is stated in the description...
    for (const range of schemaRanges) {
      expect(description, `${context} should state its limit "${range}"`).toContain(range);
    }
    // ...and every range in the description is a limit in the schema.
    for (const range of describedRanges(description)) {
      expect(schemaRanges, `${context} states "${range}", which no input field has`).toContain(
        range,
      );
    }
    // A tool takes no input exactly when its description says so.
    expect(
      description.includes("Takes no input."),
      `${context} should say "Takes no input." exactly when it has no input fields`,
    ).toBe(Object.keys(properties).length === 0);
  }
});
