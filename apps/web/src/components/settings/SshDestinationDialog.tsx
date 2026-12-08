import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";
import { T, useGT } from "gt-react";

import { updateClientSettings, useClientSettings } from "~/hooks/useSettings";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { withSshDestination } from "./sshDestination";

// The popup unmounts when closed, so each open starts from the saved destination.
function SshDestinationForm({
  environmentId,
  onSaved,
}: {
  readonly environmentId: EnvironmentId;
  readonly onSaved: () => void;
}) {
  const gt = useGT();
  const destinations = useClientSettings((settings) => settings.remoteOpenSshDestinations);
  const [destination, setDestination] = useState(() => destinations[environmentId] ?? "");
  const [invalid, setInvalid] = useState(false);

  const save = () => {
    const update = withSshDestination(destinations, environmentId, destination);
    if (update._tag === "Invalid") {
      setInvalid(true);
      return;
    }
    void updateClientSettings({ remoteOpenSshDestinations: update.destinations });
    onSaved();
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <T>SSH destination</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            Editors, terminals and file managers on this device open this environment's files over
            SSH at this destination. Leave it empty to use the address the environment advertises.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid gap-1.5">
          <Label htmlFor="environment-ssh-destination">
            <T>Destination</T>
          </Label>
          <Input
            id="environment-ssh-destination"
            value={destination}
            placeholder={gt`user@host`}
            onChange={(event) => {
              setDestination(event.target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid}
            autoFocus
            spellCheck={false}
          />
          {invalid ? (
            <p className="text-destructive text-xs">
              <T>Use a host or user@host. Neither part may start with a dash.</T>
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>
          <T>Cancel</T>
        </DialogClose>
        <Button type="submit">
          <T>Save</T>
        </Button>
      </DialogFooter>
    </form>
  );
}

export function SshDestinationDialog({
  open,
  onOpenChange,
  environmentId,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly environmentId: EnvironmentId;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <SshDestinationForm environmentId={environmentId} onSaved={() => onOpenChange(false)} />
      </DialogPopup>
    </Dialog>
  );
}
