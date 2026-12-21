import {
  buildSchema,
  isIntrospectionType,
  isNullableType,
  isObjectType,
  type GraphQLField,
  type GraphQLFieldMap,
} from "graphql";
import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
  FeedOutput,
  PostTweetInput,
  PostTweetOutput,
  ProfileInput,
  ProfileOutput,
  ViewerOutput,
} from "~/contracts";
import { typeDefs } from "~/graphql/schema";

// The schema check: the GraphQL schema is written by hand as SDL, so this
// test holds it to the contracts. Each GraphQL type must have exactly the
// fields of its contract, each nullable exactly when the contract allows
// null. A field the contract leaves out (an email, a profile id) fails here
// before it can reach a client.

const schema = buildSchema(typeDefs);

/** Each GraphQL type, and the contract object it mirrors. */
const CONTRACT_OF_TYPE: Record<string, z.AnyZodObject> = {
  Tweet: FeedOutput.element,
  Profile: ProfileOutput.unwrap(),
  Viewer: ViewerOutput.unwrap(),
  NewTweet: PostTweetOutput,
};

/** Field name → may it be null? From a contract object. */
function contractFields(contract: z.AnyZodObject): Record<string, boolean> {
  return Object.fromEntries(
    Object.entries<z.ZodTypeAny>(contract.shape).map(([name, field]) => [name, field.isNullable()]),
  );
}

/** Field name → may it be null? From a GraphQL type. */
function graphqlFields(fields: GraphQLFieldMap<unknown, unknown>): Record<string, boolean> {
  return Object.fromEntries(
    Object.values(fields).map((field) => [field.name, isNullableType(field.type)]),
  );
}

/** Argument name → may it be null? From a GraphQL field. */
function graphqlArguments(field: GraphQLField<unknown, unknown> | undefined): Record<string, boolean> {
  return Object.fromEntries((field?.args ?? []).map((arg) => [arg.name, isNullableType(arg.type)]));
}

describe("the GraphQL schema follows the shared contracts", () => {
  it("every GraphQL type has exactly the fields of its contract", () => {
    const objectTypes = Object.values(schema.getTypeMap()).filter(
      (type) => isObjectType(type) && !isIntrospectionType(type),
    );
    const rootTypes = ["Query", "Mutation"];

    // No type without a contract.
    expect(objectTypes.map((type) => type.name).sort()).toEqual(
      [...rootTypes, ...Object.keys(CONTRACT_OF_TYPE)].sort(),
    );

    // Each type: the same fields as its contract, with the same nullability.
    for (const [typeName, contract] of Object.entries(CONTRACT_OF_TYPE)) {
      const type = schema.getType(typeName);
      if (!isObjectType(type)) throw new Error(`${typeName} is not an object type`);
      expect({ [typeName]: graphqlFields(type.getFields()) }).toEqual({
        [typeName]: contractFields(contract),
      });
    }

    // The arguments are the input contracts.
    const query = schema.getQueryType()?.getFields();
    const mutation = schema.getMutationType()?.getFields();
    expect(graphqlArguments(query?.profile)).toEqual(contractFields(ProfileInput));
    expect(graphqlArguments(mutation?.postTweet)).toEqual(contractFields(PostTweetInput));

    // The root fields are null exactly where the output contracts allow it.
    expect(graphqlFields(query ?? {})).toEqual({
      feed: FeedOutput.isNullable(),
      profile: ProfileOutput.isNullable(),
      viewer: ViewerOutput.isNullable(),
    });
    expect(graphqlFields(mutation ?? {})).toEqual({ postTweet: PostTweetOutput.isNullable() });
  });
});
