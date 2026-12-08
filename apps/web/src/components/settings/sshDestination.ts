import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { SshDestination } from "@t3tools/contracts/settings";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const decodeSshDestination = Schema.decodeUnknownOption(SshDestination);

export type SshDestinationUpdate =
  | { readonly _tag: "Saved"; readonly destinations: Record<string, string> }
  | { readonly _tag: "Invalid" };

/** A blank input clears the environment's destination. */
export function withSshDestination(
  destinations: Readonly<Record<string, string>>,
  environmentId: EnvironmentId,
  input: string,
): SshDestinationUpdate {
  const trimmed = input.trim();
  if (trimmed === "") {
    const { [environmentId]: _removed, ...rest } = destinations;
    return { _tag: "Saved", destinations: rest };
  }

  const destination = decodeSshDestination(trimmed);
  if (Option.isNone(destination)) return { _tag: "Invalid" };

  return { _tag: "Saved", destinations: { ...destinations, [environmentId]: destination.value } };
}
