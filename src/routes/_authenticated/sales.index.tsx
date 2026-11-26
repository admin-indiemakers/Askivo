import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/sales/")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/sales/pipeline", search });
  },
  component: () => null,
});

