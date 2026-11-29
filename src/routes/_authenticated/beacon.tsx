import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/beacon")({
  beforeLoad: () => {
    throw redirect({ to: "/testing" });
  },
  component: () => null,
});
