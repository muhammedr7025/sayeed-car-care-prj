"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";
import { VehicleForm } from "../../components/garage/VehicleForm";
import { VehicleList } from "../../components/garage/VehicleList";
import { VehicleHistory } from "../../components/garage/VehicleHistory";
import { browserHasher } from "../../lib/sha256";
import { putObject } from "../../lib/uploader";

/** The connected garage view (PRD §8.1, VEH-1) — `/garage` renders this once
 *  `auth()` has confirmed a session. Add/remove both refetch `vehicle.list`
 *  so the list is always the server's own view, never a client-guessed one. */
export function GarageClient() {
  const trpc = useTRPC();
  const vehicles = useQuery(trpc.vehicle.list.queryOptions());
  const addVehicle = useMutation(trpc.vehicle.add.mutationOptions());
  const removeVehicle = useMutation(trpc.vehicle.remove.mutationOptions());
  const addPhoto = useMutation(trpc.vehicle.addPhoto.mutationOptions());
  const createUploadUrl = useMutation(trpc.media.createUploadUrl.mutationOptions());

  return (
    <main className="portal">
      <h1>Your garage</h1>

      <VehicleForm
        onSubmit={async (values) => {
          await addVehicle.mutateAsync(values);
          await vehicles.refetch();
        }}
      />

      {vehicles.isLoading ? <p role="status">Loading your vehicles…</p> : null}
      {vehicles.error ? <p role="alert">Could not load your vehicles. Please try again.</p> : null}
      {vehicles.data ? (
        <>
          <VehicleList
            vehicles={vehicles.data}
            hasher={browserHasher}
            onRemove={async (id) => {
              await removeVehicle.mutateAsync({ id });
              await vehicles.refetch();
            }}
            onAddPhoto={async (vehicleId, file, sha256) => {
              const { uploadUrl, storageKey } = await createUploadUrl.mutateAsync({
                purpose: "VEHICLE_PHOTO",
                vehicleId,
                sha256,
                contentType: file.type,
              });
              await putObject(uploadUrl, file);
              await addPhoto.mutateAsync({ vehicleId, storageKey });
              await vehicles.refetch();
            }}
          />

          {vehicles.data.map((vehicle) => (
            <VehicleHistory
              key={vehicle.id}
              vehicleId={vehicle.id}
              label={[vehicle.make, vehicle.model, vehicle.variant].filter(Boolean).join(" ")}
            />
          ))}
        </>
      ) : null}
    </main>
  );
}
